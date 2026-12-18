import { websiteExternalOrderId } from '../utils/websiteOrderReference';
import path from 'path';
import sharp from 'sharp';
import { NextFunction, Request, Response } from 'express';
import { Op } from 'sequelize';
import { sequelize } from '../config/database';
import {
  AuditAction,
  Complaint,
  ComplaintResolutionStatus,
  ComplaintStatus,
  Expense,
  MovementType,
  Product,
  ProductVariant,
  ReturnTicket,
  ReturnTicketParticipant,
  ReturnTicketMessage,
  ReturnTicketMessageType,
  ReturnTicketStatus,
  ReturnExecution,
  ReturnAddress,
  ReturnInspectionResult,
  ReturnSourceType,
  SaleReturnFinalOutcome,
  Sale,
  SaleItem,
  SaleReturn,
  SaleReturnDecision,
  SaleReturnItem,
  SaleReturnStatus,
  Settlement,
  StockMovement,
  User,
} from '../models';
import { auditService } from '../services/audit.service';
import { socketService } from '../services/socket.service';
import { AppError } from '../utils/errors';
import { successResponse } from '../utils/response';
import { getLocalDateString } from '../utils/dateGuard';
import { returnEvidenceDir, returnReceivedDir } from '../middlewares/uploadReturn';
import { isUserLikeRole } from '../utils/roles';

const eligibleSaleStatuses = ['PROCESSED', 'SETTLED', 'COMPLETED'];
const activeComplaintStatuses = [
  ComplaintStatus.PENDING_TCP_REVIEW,
  ComplaintStatus.ACCEPTED_BY_TCP,
  ComplaintStatus.REPLACEMENT_SHIPPED,
];

type UploadedFileMap = { [fieldname: string]: Express.Multer.File[] } | undefined;

function generateReturnNumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const random = Math.floor(1000 + Math.random() * 9000);
  return `RTR-${y}${m}${d}-${random}`;
}

async function storePhotos(files: Express.Multer.File[], directory: string, prefix: string) {
  const storedPhotos: string[] = [];

  for (const file of files) {
    const filename = `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e9)}.webp`;
    const absolutePath = path.join(directory, filename);

    await sharp(file.buffer)
      .rotate()
      .resize(1280, 1280, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 70 })
      .toFile(absolutePath);

    storedPhotos.push(
      directory === returnEvidenceDir
        ? `/uploads/returns/evidence/${filename}`
        : `/uploads/returns/received/${filename}`
    );
  }

  return storedPhotos;
}

function parseItemsPayload(rawItems: unknown) {
  if (Array.isArray(rawItems)) return rawItems;
  if (typeof rawItems === 'string') {
    try {
      const parsed = JSON.parse(rawItems);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      throw new AppError('Format item retur tidak valid', 400);
    }
  }
  return [];
}

async function getExistingReturnedQtyMap(saleId: string) {
  const existingItems = await SaleReturnItem.findAll({
    include: [
      {
        model: SaleReturn,
        as: 'returnRecord',
        required: true,
        where: {
          saleId,
          status: {
            [Op.ne]: SaleReturnStatus.REJECTED,
          },
        },
        attributes: [],
      },
    ],
    attributes: ['saleItemId', 'qtyRequested'],
  });

  const qtyMap = new Map<string, number>();
  for (const item of existingItems) {
    qtyMap.set(item.saleItemId, (qtyMap.get(item.saleItemId) || 0) + Number(item.qtyRequested || 0));
  }

  return qtyMap;
}

function ensureEligibleSaleStatus(status: string) {
  if (!eligibleSaleStatuses.includes(status)) {
    throw new AppError('Retur hanya bisa dibuat untuk penjualan yang sudah diproses, selesai, atau pelunasan', 400);
  }
}

async function ensureNoActiveComplaint(saleId: string, transaction?: any) {
  const activeComplaint = await Complaint.findOne({
    where: {
      saleId,
      status: {
        [Op.in]: activeComplaintStatuses,
      },
    },
    transaction,
  });

  if (activeComplaint) {
    if (
      [ComplaintStatus.PENDING_TCP_REVIEW, ComplaintStatus.ACCEPTED_BY_TCP].includes(
        activeComplaint.status as ComplaintStatus
      )
    ) {
      await activeComplaint.update(
        {
          status: ComplaintStatus.CONVERTED_TO_RETURN,
        },
        { transaction }
      );

      return activeComplaint;
    }

    throw new AppError(
      'Pesanan ini sedang memiliki proses komplen aktif. Selesaikan komplen terlebih dahulu sebelum membuat retur',
      400
    );
  }

  return null;
}

async function ensureLegacyFinalizationAllowed(returnId: string, transaction?: any) {
  const linkedTicket = await ReturnTicket.findOne({
    where: { saleReturnId: returnId },
    transaction,
  });

  if (
    linkedTicket &&
    ![ReturnTicketStatus.REJECTED, ReturnTicketStatus.COMPLETED].includes(linkedTicket.status)
  ) {
    throw new AppError(
      'Keputusan akhir retur ini harus diproses melalui Tiket Retur agar diskusi, keputusan, dan eksekusi tetap sinkron',
      400
    );
  }

  return linkedTicket;
}

function returnStatusLabel(status: SaleReturnStatus) {
  const map: Record<string, string> = {
    PENDING_REVIEW: 'Menunggu Review Admin',
    WAITING_ITEM_RETURN: 'Retur Disetujui - Menunggu Barang Dikirim Customer',
    ITEM_RECEIVED: 'Barang Retur Sudah Diterima Gudang',
    REJECTED: 'Retur Ditolak',
    RESTOCKED: 'Retur Selesai - Barang Masuk Stok',
    DAMAGED: 'Retur Selesai - Barang Tidak Layak',
    RESENT: 'Barang Pengganti Diproses',
    COMPLETED: 'Retur Selesai',
  };
  return map[status] || status;
}

async function notifyWebsiteReturnStatus(record: SaleReturn, note = '') {
  const url = String(process.env.LUNA_WEB_RETURN_STATUS_URL || '');
  const token = String(process.env.LUNA_WEB_ORDER_TOKEN || '');
  if (!url || !token) return;

  try {
    const payloadRecord = record.sale
      ? record
      : await SaleReturn.findByPk(record.id, { include: [{ model: Sale, as: 'sale' }] });
    let linkedSale = payloadRecord?.sale;
    if (linkedSale && (linkedSale.platform === undefined || linkedSale.notes === undefined)) linkedSale = await Sale.findByPk(linkedSale.id) || undefined;
    if (!linkedSale || String(linkedSale.platform) !== 'WEBSITE') return;
    const externalOrderId = websiteExternalOrderId(linkedSale);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Luna-Webhook-Token': token,
        },
        body: JSON.stringify({
          order_id: externalOrderId,
          return_number: payloadRecord?.returnNumber || record.returnNumber,
          status: record.status,
          status_label: returnStatusLabel(record.status),
          note,
          updated_at: new Date().toISOString(),
        }),
      });
      const responseBody = await response.json().catch(() => null) as { success?: boolean; duplicate?: boolean } | null;
      if (!response.ok || responseBody?.success !== true) {
        throw new Error(`Website callback rejected (${response.status})`);
      }
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    console.error('Gagal mengirim status retur ke website Lunarea', error instanceof Error ? error.message : 'unknown');
  }
}

async function resolveReplacementStock(options: {
  productId: string;
  variantName?: string | null;
  qty: number;
  transaction: any;
}) {
  const product = await Product.findByPk(options.productId, { transaction: options.transaction });
  if (!product) {
    throw new AppError('Produk pengganti tidak ditemukan', 404);
  }

  if (product.stock < options.qty) {
    throw new AppError(`Stok produk pengganti ${product.name} tidak mencukupi`, 400);
  }

  let variant = null;
  if (options.variantName) {
    variant = await ProductVariant.findOne({
      where: { productId: options.productId, value: options.variantName },
      transaction: options.transaction,
    });

    if (!variant) {
      throw new AppError(`Varian pengganti ${options.variantName} tidak ditemukan`, 404);
    }

    if (variant.stock < options.qty) {
      throw new AppError(`Stok varian pengganti ${options.variantName} tidak mencukupi`, 400);
    }
  }

  return { product, variant };
}

async function getPermanentDeleteImpact(returnId: string, transaction?: any) {
  const record = await SaleReturn.findByPk(returnId, {
    include: [{ model: Sale, as: 'sale', attributes: ['id', 'saleNumber', 'status', 'totalAmount'] }],
    transaction,
  });
  if (!record) throw new AppError('Data retur tidak ditemukan', 404);

  const ticket = await ReturnTicket.findOne({ where: { saleReturnId: record.id }, transaction });
  const ticketNumber = ticket?.ticketNumber || null;
  const references = [
    `RETURN_RESEND:${record.returnNumber}`,
    `RETURN_RESTOCK:${record.returnNumber}`,
    ...(ticketNumber ? [
      `RETURN_TICKET_RESTOCK:${ticketNumber}`,
      `RETURN_TICKET_RESEND:${ticketNumber}`,
      `RETURN_TICKET_COMPONENT:${ticketNumber}`,
    ] : []),
  ];

  const [itemCount, messageCount, participantCount, executionCount, linkedMovements, linkedExpenses, linkedComplaint] = await Promise.all([
    SaleReturnItem.count({ where: { returnId: record.id }, transaction }),
    ticket ? ReturnTicketMessage.count({ where: { ticketId: ticket.id }, transaction }) : 0,
    ticket ? ReturnTicketParticipant.count({ where: { ticketId: ticket.id }, transaction }) : 0,
    ticket ? ReturnExecution.count({ where: { ticketId: ticket.id }, transaction }) : 0,
    StockMovement.findAll({ where: { reference: { [Op.in]: references } }, attributes: ['id', 'reference', 'type', 'quantity'], transaction }),
    Expense.findAll({
      where: { [Op.or]: [
        { description: { [Op.like]: `%${record.returnNumber}%` } },
        ...(ticketNumber ? [{ description: { [Op.like]: `%${ticketNumber}%` } }] : []),
      ] },
      attributes: ['id', 'description', 'amount', 'category'],
      transaction,
    }),
    record.sourceComplaintId
      ? Complaint.findByPk(record.sourceComplaintId, { attributes: ['id', 'complaintNumber', 'status', 'linkedReturnId'], transaction })
      : null,
  ]);

  const blockers: string[] = [];
  if (linkedMovements.length) blockers.push('Ada pergerakan stok terkait. Koreksi stok harus ditangani sebagai transaksi tersendiri sebelum retur dihapus.');
  if (linkedExpenses.length || Number(record.refundPaidAmount || 0) > 0) blockers.push('Ada pengeluaran/refund yang sudah tercatat. Riwayat kas tidak boleh dihapus bersama data retur.');

  return {
    record,
    ticket,
    linkedComplaint,
    impact: {
      returnNumber: record.returnNumber,
      saleNumber: record.sale?.saleNumber || null,
      status: record.status,
      items: itemCount,
      ticket: ticket ? 1 : 0,
      messages: messageCount,
      participants: participantCount,
      executions: executionCount,
      stockMovements: linkedMovements.map((movement: any) => ({
        reference: movement.reference,
        type: movement.type,
        quantity: Number(movement.quantity || 0),
      })),
      expenses: linkedExpenses.map((expense: any) => ({
        description: expense.description,
        category: expense.category,
        amount: Number(expense.amount || 0),
      })),
      sourceComplaint: linkedComplaint?.complaintNumber || null,
      returnCreditAmount: Number(record.returnCreditAmount || 0),
      receivableCreditAmount: Number(record.receivableCreditAmount || 0),
      refundDueAmount: Number(record.refundDueAmount || 0),
      refundPaidAmount: Number(record.refundPaidAmount || 0),
      blockers,
      canDelete: blockers.length === 0,
    },
  };
}

export const returnController = {
  async getSummary(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const activeStatuses = [
        SaleReturnStatus.PENDING_REVIEW,
        SaleReturnStatus.WAITING_ITEM_RETURN,
        SaleReturnStatus.ITEM_RECEIVED,
      ];

      const where: any = {
        status: {
          [Op.in]: activeStatuses,
        },
      };

      if (isUserLikeRole(req.user.roleName)) {
        where.requestedBy = req.user.id;
      }

      const activeCount = await SaleReturn.count({ where });
      const pendingReviewCount = await SaleReturn.count({
        where: {
          ...where,
          status: SaleReturnStatus.PENDING_REVIEW,
        },
      });

      return successResponse(
        res,
        {
          activeCount,
          pendingReviewCount,
          badgeCount: activeCount,
        },
        'Ringkasan retur berhasil diambil',
        200
      );
    } catch (error) {
      return next(error);
    }
  },

  async getEligibleSales(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        return successResponse(res, [], 'Eligible return sales retrieved', 200);
      }

      const where: any = {
        status: {
          [Op.in]: eligibleSaleStatuses,
        },
        isInitialBalance: false,
        [Op.or]: [
          { saleNumber: { [Op.like]: `%${q}%` } },
          { customerName: { [Op.like]: `%${q}%` } },
        ],
      };

      if (isUserLikeRole(req.user.roleName)) {
        where.createdBy = req.user.id;
      }

      const sales = await Sale.findAll({
        where,
        include: [
          {
            model: SaleItem,
            as: 'items',
            include: [
              {
                model: Product,
                as: 'product',
                attributes: ['id', 'sku', 'name', 'unit', 'stock', 'sellingPrice'],
              },
            ],
          },
        ],
        order: [['saleDate', 'DESC']],
        limit: 20,
      });

      return successResponse(res, sales, 'Eligible return sales retrieved', 200);
    } catch (error) {
      return next(error);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const filesMap = (req.files as UploadedFileMap) || {};
      const evidencePhotos = filesMap.evidencePhotos || [];
      if (!evidencePhotos.length) {
        throw new AppError('Minimal 1 foto bukti retur wajib diunggah', 400);
      }
      if (evidencePhotos.length > 5) {
        throw new AppError('Maksimal 5 foto bukti retur', 400);
      }

      const { saleId, reason } = req.body;
      const returnAddress = String(req.body.returnAddress || '').toUpperCase() as ReturnAddress;
      const items = parseItemsPayload(req.body.items);
      const requestDate =
        isUserLikeRole(req.user.roleName)
          ? getLocalDateString(new Date())
          : String(req.body.requestDate || getLocalDateString(new Date()));

      if (!saleId || String(reason || '').trim().length < 5) {
        throw new AppError('Penjualan dan alasan retur wajib diisi', 400);
      }
      if (!Object.values(ReturnAddress).includes(returnAddress)) {
        throw new AppError('Pilih alamat retur Pusat atau BSB', 400);
      }
      if (!Array.isArray(items) || items.length === 0) {
        throw new AppError('Minimal 1 item retur wajib dipilih', 400);
      }

      const sale = await Sale.findByPk(saleId, {
        include: [
          {
            model: SaleItem,
            as: 'items',
            include: [{ model: Product, as: 'product' }],
          },
        ],
        transaction,
      });

      if (!sale) throw new AppError('Penjualan tidak ditemukan', 404);
      ensureEligibleSaleStatus(String(sale.status));
      const convertedComplaint = await ensureNoActiveComplaint(sale.id, transaction);

      if (isUserLikeRole(req.user.roleName) && sale.createdBy !== req.user.id) {
        throw new AppError('Anda hanya dapat membuat retur untuk penjualan milik sendiri', 403);
      }

      const existingQtyMap = await getExistingReturnedQtyMap(sale.id);
      const saleItemsById = new Map((sale.items || []).map((item) => [item.id, item]));

      for (const item of items) {
        const saleItem = saleItemsById.get(String(item.saleItemId || ''));
        const qtyRequested = Number(item.qtyRequested || 0);

        if (!saleItem) {
          throw new AppError('Ada item retur yang tidak sesuai dengan penjualan', 400);
        }
        if (!Number.isInteger(qtyRequested) || qtyRequested <= 0) {
          throw new AppError('Qty retur harus bilangan bulat lebih dari 0', 400);
        }
        const existingReturnedQty = existingQtyMap.get(saleItem.id) || 0;
        if (existingReturnedQty + qtyRequested > saleItem.quantity) {
          throw new AppError(`Qty retur untuk item ${saleItem.id} melebihi qty penjualan`, 400);
        }
      }

      const storedEvidencePhotos = await storePhotos(evidencePhotos, returnEvidenceDir, 'return-evidence');

      const createdReturn = await SaleReturn.create(
        {
          returnNumber: generateReturnNumber(),
          saleId: sale.id,
          requestedBy: req.user.id,
          sourceType: ReturnSourceType.DIRECT,
          status: SaleReturnStatus.PENDING_REVIEW,
          reason: String(reason).trim(),
          requestDate: new Date(requestDate),
          evidencePhotos: storedEvidencePhotos,
          returnAddress,
          arrivalDeadlineAt: returnAddress === ReturnAddress.PUSAT
            ? new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
            : null,
        },
        { transaction }
      );

      for (const item of items) {
        const saleItem = saleItemsById.get(String(item.saleItemId))!;
        if (!saleItem.productId) throw new AppError('Item komponen tidak bisa dijadikan retur stok', 400);
        await SaleReturnItem.create(
          {
            returnId: createdReturn.id,
            saleItemId: saleItem.id,
            productId: saleItem.productId,
            variantName: saleItem.variantName || null,
            qtySold: saleItem.quantity,
            qtyRequested: Number(item.qtyRequested),
          },
          { transaction }
        );
      }

      await auditService.log(
        {
          userId: req.user.id,
          action: AuditAction.CREATE,
          entity: 'SaleReturn',
          entityId: createdReturn.id,
          before: null,
          after: {
            returnNumber: createdReturn.returnNumber,
            saleId: createdReturn.saleId,
            status: createdReturn.status,
            items,
          },
          ip: req.ip || req.socket.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
        },
        transaction
      );

      if (convertedComplaint) {
        await auditService.log(
          {
            userId: req.user.id,
            action: AuditAction.UPDATE,
            entity: 'Complaint',
            entityId: convertedComplaint.id,
            before: {
              ...convertedComplaint.toJSON(),
              status:
                convertedComplaint.previous('status') || convertedComplaint.status,
            },
            after: convertedComplaint.toJSON(),
            ip: req.ip || req.socket.remoteAddress || '',
            userAgent: req.headers['user-agent'] || '',
          },
          transaction
        );
      }

      await transaction.commit();

      const result = await SaleReturn.findByPk(createdReturn.id, {
        include: [
          { model: Sale, as: 'sale' },
          {
            model: SaleReturnItem,
            as: 'items',
            include: [
              { model: SaleItem, as: 'saleItem' },
              { model: Product, as: 'product', attributes: ['id', 'sku', 'name', 'unit'] },
            ],
          },
        ],
      });

      socketService.emitToAdmins('notification:new', {
        message: 'Retur baru',
        description: `Retur ${createdReturn.returnNumber} siap diproses`,
        type: 'INFO',
      });
      if (createdReturn.returnAddress === ReturnAddress.PUSAT) {
        socketService.emitToRole('TCP', 'notification:new', {
          message: 'Retur menuju Pusat',
          description: `Retur ${createdReturn.returnNumber} menunggu diproses. Batas konfirmasi penerimaan: ${createdReturn.arrivalDeadlineAt?.toISOString() || '2 hari sejak pengajuan'}.`,
          type: 'INFO',
        });
      }
      if (convertedComplaint) {
        socketService.emitToUser(convertedComplaint.createdBy, 'notification:new', {
          message: 'Komplen dialihkan menjadi retur',
          description: `Komplen ${convertedComplaint.complaintNumber} dilanjutkan lewat retur ${createdReturn.returnNumber}`,
          type: 'INFO',
        });
        socketService.broadcastDataRefresh('complaints');
      }
      socketService.broadcastDataRefresh('returns');

      return successResponse(res, result, 'Retur berhasil diajukan', 201);
    } catch (error) {
      await transaction.rollback();
      return next(error);
    }
  },

  async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const { page = 1, limit = 10, status = '', search = '' } = req.query;
      const offset = (Number(page) - 1) * Number(limit);
      const where: any = {};

      if (status) where.status = status;
      if (isUserLikeRole(req.user.roleName)) where.requestedBy = req.user.id;
      if (search) {
        where[Op.or] = [
          { returnNumber: { [Op.like]: `%${String(search)}%` } },
          { '$sale.saleNumber$': { [Op.like]: `%${String(search)}%` } },
          { '$sale.customerName$': { [Op.like]: `%${String(search)}%` } },
        ];
      }

      const { count, rows } = await SaleReturn.findAndCountAll({
        where,
        include: [
          {
            model: Sale,
            as: 'sale',
            attributes: ['id', 'saleNumber', 'saleDate', 'customerName', 'status'],
          },
          {
            model: User,
            as: 'requester',
            attributes: ['id', 'fullName', 'username'],
          },
          {
            model: SaleReturnItem,
            as: 'items',
            attributes: ['id', 'qtyRequested', 'qtyReceived', 'resolution'],
          },
          {
            model: ReturnTicket,
            as: 'ticket',
            attributes: ['id', 'ticketNumber', 'status', 'deadlineAt'],
          },
        ],
        distinct: true,
        limit: Number(limit),
        offset,
        order: [['createdAt', 'DESC']],
      });

      return successResponse(
        res,
        {
          returns: rows,
          pagination: {
            total: count,
            page: Number(page),
            limit: Number(limit),
            totalPages: Math.ceil(count / Number(limit)),
          },
        },
        'Return list retrieved successfully',
        200
      );
    } catch (error) {
      return next(error);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const record = await SaleReturn.findByPk(req.params.id, {
        include: [
          {
            model: Sale,
            as: 'sale',
            include: [
              {
                model: SaleItem,
                as: 'items',
                include: [{ model: Product, as: 'product', attributes: ['id', 'sku', 'name', 'unit'] }],
              },
            ],
          },
          {
            model: SaleReturnItem,
            as: 'items',
            include: [
              { model: SaleItem, as: 'saleItem' },
              { model: Product, as: 'product', attributes: ['id', 'sku', 'name', 'unit', 'stock'] },
              { model: Product, as: 'replacementProduct', attributes: ['id', 'sku', 'name', 'unit'] },
            ],
          },
          { model: ReturnTicket, as: 'ticket' },
          { model: User, as: 'requester', attributes: ['id', 'fullName', 'username'] },
          { model: User, as: 'reviewer', attributes: ['id', 'fullName', 'username'] },
          { model: User, as: 'receiver', attributes: ['id', 'fullName', 'username'] },
          { model: User, as: 'processor', attributes: ['id', 'fullName', 'username'] },
        ],
      });

      if (!record) throw new AppError('Data retur tidak ditemukan', 404);
      if (isUserLikeRole(req.user.roleName) && record.requestedBy !== req.user.id) {
        throw new AppError('Anda tidak berhak melihat retur ini', 403);
      }

      return successResponse(res, record, 'Return detail retrieved successfully', 200);
    } catch (error) {
      return next(error);
    }
  },

  async getPermanentDeleteImpact(req: Request, res: Response, next: NextFunction) {
    try {
      if (req.user?.roleName.toUpperCase() !== 'DEV') throw new AppError('Aksi ini hanya tersedia untuk DEV', 403);
      const { impact } = await getPermanentDeleteImpact(req.params.id);
      return successResponse(res, impact, 'Dampak penghapusan retur berhasil dimuat', 200);
    } catch (error) {
      return next(error);
    }
  },

  async permanentlyDelete(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user || req.user.roleName.toUpperCase() !== 'DEV') {
        throw new AppError('Aksi ini hanya tersedia untuk DEV', 403);
      }
      const reason = String(req.body.reason || '').trim();
      if (reason.length < 10) throw new AppError('Alasan penghapusan wajib minimal 10 karakter', 400);

      const { record, ticket, linkedComplaint, impact } = await getPermanentDeleteImpact(req.params.id, transaction);
      if (String(req.body.confirmReturnNumber || '').trim() !== record.returnNumber) {
        throw new AppError('Nomor retur konfirmasi tidak cocok', 400);
      }
      if (!impact.canDelete) {
        throw new AppError(impact.blockers.join(' '), 409);
      }
      const sale = await Sale.findByPk(record.saleId, { transaction, lock: transaction.LOCK.UPDATE });

      const before = {
        returnNumber: record.returnNumber,
        saleId: record.saleId,
        saleNumber: impact.saleNumber,
        status: record.status,
        sourceComplaintId: record.sourceComplaintId,
        itemCount: impact.items,
        ticketNumber: ticket?.ticketNumber || null,
        ticketChildren: {
          messages: impact.messages,
          participants: impact.participants,
          executions: impact.executions,
        },
        returnCreditAmount: impact.returnCreditAmount,
        receivableCreditAmount: impact.receivableCreditAmount,
        refundDueAmount: impact.refundDueAmount,
        refundPaidAmount: impact.refundPaidAmount,
      };

      if (ticket) {
        await ReturnExecution.destroy({ where: { ticketId: ticket.id }, transaction });
        await ReturnTicketMessage.destroy({ where: { ticketId: ticket.id }, transaction });
        await ReturnTicketParticipant.destroy({ where: { ticketId: ticket.id }, transaction });
        await ticket.destroy({ transaction });
      }
      await SaleReturnItem.destroy({ where: { returnId: record.id }, transaction });

      if (linkedComplaint?.linkedReturnId === record.id) {
        const complaint = await Complaint.findByPk(linkedComplaint.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (complaint?.linkedReturnId === record.id) {
          await complaint.update({
            linkedReturnId: null,
            status: ComplaintStatus.FOLLOW_UP_REQUIRED,
            resolutionType: null,
            resolutionStatus: ComplaintResolutionStatus.PENDING_DECISION,
            resolutionNotes: `Retur ${record.returnNumber} dihapus oleh DEV; pilih tindak lanjut komplen kembali.`,
            resolvedBy: null,
            resolvedAt: null,
          }, { transaction });
        }
      }

      await record.destroy({ transaction });
      if (sale) {
        const remainingReceivableCredits = Number(await SaleReturn.sum('receivableCreditAmount', {
          where: { saleId: sale.id, status: SaleReturnStatus.DAMAGED },
          transaction,
        }) || 0);
        const settlement = await Settlement.findOne({ where: { saleId: sale.id }, transaction, lock: transaction.LOCK.UPDATE });
        if (settlement) {
          const adjustedGrossAmount = Math.max(Number(sale.totalAmount) - remainingReceivableCredits, 0);
          await settlement.update({ grossAmount: adjustedGrossAmount.toFixed(2) }, { transaction });
        }
      }

      await auditService.log({
        userId: req.user.id,
        action: AuditAction.DELETE,
        entity: 'SaleReturn',
        entityId: record.id,
        before,
        after: {
          deleted: true,
          reason,
          deletedChildren: {
            items: impact.items,
            tickets: impact.ticket,
            messages: impact.messages,
            participants: impact.participants,
            executions: impact.executions,
          },
          preservedLedgerRecords: true,
          sourceSalePreserved: true,
        },
        ip: req.ip || req.socket.remoteAddress || '',
        userAgent: req.headers['user-agent'] || '',
      }, transaction);

      await transaction.commit();
      socketService.broadcastDataRefresh('returns');
      socketService.broadcastDataRefresh('return-tickets');
      socketService.broadcastDataRefresh('complaints');
      socketService.broadcastDataRefresh('finance');
      return successResponse(res, { id: record.id, returnNumber: record.returnNumber }, 'Data retur dan seluruh data proses turunannya berhasil dihapus', 200);
    } catch (error) {
      if (!(transaction as any).finished) await transaction.rollback();
      return next(error);
    }
  },

  async review(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const { action, rejectionReason } = req.body;
      const record = await SaleReturn.findByPk(req.params.id, { transaction });
      if (!record) throw new AppError('Data retur tidak ditemukan', 404);
      if (record.status !== SaleReturnStatus.PENDING_REVIEW) {
        throw new AppError('Retur ini sudah diproses review-nya', 400);
      }

      const normalizedAction = String(action || '').toUpperCase();
      if (!['APPROVE', 'REJECT'].includes(normalizedAction)) {
        throw new AppError('Aksi review tidak valid', 400);
      }
      if (normalizedAction === 'REJECT' && String(rejectionReason || '').trim().length < 5) {
        throw new AppError('Alasan penolakan wajib diisi minimal 5 karakter', 400);
      }

      const before = record.toJSON();
      await record.update(
        {
          status:
            normalizedAction === 'APPROVE'
              ? SaleReturnStatus.WAITING_ITEM_RETURN
              : SaleReturnStatus.REJECTED,
          reviewedBy: req.user.id,
          reviewedAt: new Date(),
          rejectionReason:
            normalizedAction === 'REJECT' ? String(rejectionReason).trim() : null,
        },
        { transaction }
      );

      await auditService.log(
        {
          userId: req.user.id,
          action: AuditAction.UPDATE,
          entity: 'SaleReturn',
          entityId: record.id,
          before,
          after: record.toJSON(),
          ip: req.ip || req.socket.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
        },
        transaction
      );

      if (normalizedAction === 'REJECT') {
        const ticket = await ReturnTicket.findOne({
          where: { saleReturnId: record.id },
          transaction,
        lock: transaction.LOCK.UPDATE,
        });

        if (ticket && ![ReturnTicketStatus.REJECTED, ReturnTicketStatus.COMPLETED].includes(ticket.status)) {
          await ticket.update(
            {
              status: ReturnTicketStatus.REJECTED,
              resolvedAt: new Date(),
            },
            { transaction }
          );

          await ReturnTicketMessage.create(
            {
              ticketId: ticket.id,
              senderId: req.user.id,
              message: `Tiket retur ditutup karena pengajuan retur ditolak${record.rejectionReason ? ` — ${record.rejectionReason}` : ''}`,
              messageType: ReturnTicketMessageType.SYSTEM,
            },
            { transaction }
          );
        }
      }

      await transaction.commit();
      await notifyWebsiteReturnStatus(
        record,
        normalizedAction === 'APPROVE'
          ? 'Pengajuan retur disetujui. Silakan lanjutkan proses pengiriman barang retur sesuai arahan admin.'
          : String(rejectionReason || 'Pengajuan retur ditolak.')
      );
      socketService.broadcastDataRefresh('returns');
      socketService.broadcastDataRefresh('return-tickets');

      return successResponse(
        res,
        record,
        normalizedAction === 'APPROVE' ? 'Pengajuan retur berhasil disetujui' : 'Pengajuan retur berhasil ditolak',
        200
      );
    } catch (error) {
      await transaction.rollback();
      return next(error);
    }
  },

  async receive(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const record = await SaleReturn.findByPk(req.params.id, { transaction });
      if (!record) throw new AppError('Data retur tidak ditemukan', 404);
      if (record.status !== SaleReturnStatus.WAITING_ITEM_RETURN) {
        throw new AppError('Retur ini belum siap diterima', 400);
      }

      const filesMap = (req.files as UploadedFileMap) || {};
      const receivedPhotos = filesMap.receivedPhotos || [];
      const storedReceivedPhotos = receivedPhotos.length
        ? await storePhotos(receivedPhotos, returnReceivedDir, 'return-received')
        : [];

      const before = record.toJSON();
      await record.update(
        {
          status: SaleReturnStatus.ITEM_RECEIVED,
          receivedBy: req.user.id,
          receivedAt: new Date(),
          receivedPhotos: storedReceivedPhotos.length ? storedReceivedPhotos : record.receivedPhotos,
        },
        { transaction }
      );

      await auditService.log(
        {
          userId: req.user.id,
          action: AuditAction.UPDATE,
          entity: 'SaleReturn',
          entityId: record.id,
          before,
          after: record.toJSON(),
          ip: req.ip || req.socket.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
        },
        transaction
      );

      await transaction.commit();
      await notifyWebsiteReturnStatus(record, 'Barang retur sudah diterima gudang dan sedang masuk tahap pemeriksaan.');
      socketService.broadcastDataRefresh('returns');

      return successResponse(res, record, 'Retur berhasil ditandai barang sudah diterima', 200);
    } catch (error) {
      await transaction.rollback();
      return next(error);
    }
  },

  async inspect(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const record = await SaleReturn.findByPk(req.params.id, { transaction });
      if (!record) throw new AppError('Data retur tidak ditemukan', 404);
      if (record.status !== SaleReturnStatus.ITEM_RECEIVED) {
        throw new AppError('Inspeksi hanya bisa dilakukan setelah barang retur diterima', 400);
      }

      const inspectionResult = String(req.body.inspectionResult || '').toUpperCase();
      if (inspectionResult !== ReturnInspectionResult.NOT_GOOD) {
        throw new AppError('Sesuai kebijakan, barang retur tidak boleh ditandai layak jual', 400);
      }

      const before = record.toJSON();
      await record.update(
        {
          inspectionResult: inspectionResult as ReturnInspectionResult,
          inspectionNotes: String(req.body.inspectionNotes || '').trim() || record.inspectionNotes || null,
          inspectedBy: req.user.id,
          inspectedAt: new Date(),
        },
        { transaction }
      );

      await auditService.log(
        {
          userId: req.user.id,
          action: AuditAction.UPDATE,
          entity: 'SaleReturn',
          entityId: record.id,
          before,
          after: record.toJSON(),
          ip: req.ip || req.socket.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
        },
        transaction
      );

      await transaction.commit();
      await notifyWebsiteReturnStatus(
        record,
        String(req.body.inspectionNotes || record.inspectionNotes || 'Barang retur sudah selesai diperiksa.')
      );
      socketService.broadcastDataRefresh('returns');

      return successResponse(res, record, 'Hasil inspeksi retur berhasil disimpan', 200);
    } catch (error) {
      await transaction.rollback();
      return next(error);
    }
  },

  async writeOff(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const record = await SaleReturn.findByPk(req.params.id, {
        include: [{ model: SaleReturnItem, as: 'items' }],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!record) throw new AppError('Data retur tidak ditemukan', 404);
      if (record.status !== SaleReturnStatus.ITEM_RECEIVED) {
        throw new AppError('Retur belum berada pada tahap inspeksi', 400);
      }

      const sale = await Sale.findByPk(record.saleId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!sale) throw new AppError('Penjualan asal tidak ditemukan', 404);
      const existingSettlement = await Settlement.findOne({
        where: { saleId: record.saleId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const isAlreadySettled = sale.status === 'SETTLED' || Boolean(existingSettlement);

      const payloadItems = parseItemsPayload(req.body.items);
      if (!payloadItems.length) throw new AppError('Detail item hangus wajib diisi', 400);

      const returnItems = (record.items || []) as SaleReturnItem[];
      const itemsById = new Map<string, SaleReturnItem>(returnItems.map((item) => [item.id, item]));
      if (payloadItems.length !== returnItems.length) {
        throw new AppError('Semua item pada pengajuan harus dicatat sebelum retur diselesaikan', 400);
      }
      const processedItemIds = new Set<string>();
      let calculatedLoss = 0;

      for (const item of payloadItems) {
        const returnItem = itemsById.get(String(item.returnItemId || ''));
        const qtyWrittenOff = Number(item.qtyWrittenOff || item.qtyReceived || 0);
        if (!returnItem) throw new AppError('Item retur tidak ditemukan', 400);
        if (processedItemIds.has(returnItem.id)) throw new AppError('Item retur terduplikasi', 400);
        processedItemIds.add(returnItem.id);
        if (!Number.isInteger(qtyWrittenOff) || qtyWrittenOff !== returnItem.qtyRequested) {
          throw new AppError('Qty yang dicatat tidak layak jual harus sama dengan qty yang diajukan', 400);
        }

        const saleItem = await SaleItem.findByPk(returnItem.saleItemId, { transaction });
        if (saleItem) {
          const unitValue = Number(saleItem.subtotal) / Number(saleItem.quantity || 1);
          calculatedLoss += qtyWrittenOff * unitValue;
        }

        await returnItem.update(
          {
            qtyReceived: qtyWrittenOff,
            resolution: SaleReturnDecision.DAMAGED,
            inspectionResult: ReturnInspectionResult.NOT_GOOD,
            finalOutcome: SaleReturnFinalOutcome.WRITE_OFF,
            qtyWrittenOff,
            qtyRepaired: null,
            qtyRestocked: null,
            itemNotes: String(item.itemNotes || '').trim() || null,
            replacementProductId: null,
            replacementVariantName: null,
            replacementQty: null,
          },
          { transaction }
        );
      }

      const returnCreditAmount = calculatedLoss;
      const receivableCreditAmount = isAlreadySettled ? 0 : returnCreditAmount;
      const refundDueAmount = isAlreadySettled ? returnCreditAmount : 0;
      const notes = String(req.body.finalOutcomeNotes || req.body.inspectionNotes || '').trim() || `Retur hangus ${record.returnNumber}`;

      const before = record.toJSON();
      await record.update(
        {
          status: SaleReturnStatus.DAMAGED,
          inspectionDecision: SaleReturnDecision.DAMAGED,
          inspectionResult: ReturnInspectionResult.NOT_GOOD,
          finalOutcome: SaleReturnFinalOutcome.WRITE_OFF,
          inspectionNotes: String(req.body.inspectionNotes || '').trim() || null,
          finalOutcomeNotes: notes,
          processedBy: req.user.id,
          processedAt: new Date(),
          finalizedBy: req.user.id,
          finalizedAt: new Date(),
          returnCreditAmount: returnCreditAmount.toFixed(2),
          receivableCreditAmount: receivableCreditAmount.toFixed(2),
          refundDueAmount: refundDueAmount.toFixed(2),
          refundPaidAmount: '0.00',
          refundStatus: refundDueAmount > 0 ? 'PENDING' : 'NOT_REQUIRED',
          refundPaidAt: null,
          refundPaymentMethod: null,
          refundReference: null,
          refundNotes: null,
          financialImpactAmount: '0.00',
        },
        { transaction }
      );

      await auditService.log(
        {
          userId: req.user.id,
          action: AuditAction.UPDATE,
          entity: 'SaleReturn',
          entityId: record.id,
          before,
          after: record.toJSON(),
          ip: req.ip || req.socket.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
        },
        transaction
      );

      await transaction.commit();
      await notifyWebsiteReturnStatus(record, 'Retur selesai dan barang ditandai hangus/tidak masuk stok jual.');
      socketService.broadcastDataRefresh('returns');
      socketService.broadcastDataRefresh('finance');

      return successResponse(res, record, 'Retur berhasil ditandai hangus', 200);
    } catch (error) {
      await transaction.rollback();
      return next(error);
    }
  },

  async refund(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user) throw new AppError('Authentication required', 401);
      const record = await SaleReturn.findByPk(req.params.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!record) throw new AppError('Data retur tidak ditemukan', 404);
      if (record.status !== SaleReturnStatus.DAMAGED || record.refundStatus !== 'PENDING') {
        throw new AppError('Retur ini tidak memiliki refund yang menunggu pencatatan', 400);
      }

      const paymentMethod = String(req.body.paymentMethod || '').toUpperCase();
      if (!['CASH', 'BANK', 'PLATFORM'].includes(paymentMethod)) {
        throw new AppError('Pilih metode refund yang valid', 400);
      }
      const reference = String(req.body.reference || '').trim();
      const notes = String(req.body.notes || '').trim();
      if (paymentMethod !== 'CASH' && reference.length < 3) {
        throw new AppError('Referensi transfer atau refund platform wajib diisi', 400);
      }
      if (paymentMethod === 'CASH' && notes.length < 3) {
        throw new AppError('Catatan penerimaan refund tunai wajib diisi', 400);
      }

      const amount = Number(record.refundDueAmount || 0);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new AppError('Nilai refund retur tidak valid', 400);
      }
      const paidAt = new Date();
      const before = record.toJSON();
      await Expense.create(
        {
          category: 'OTHER',
          description: `Refund retur ${record.returnNumber}`,
          amount: amount.toFixed(2),
          expenseDate: paidAt,
          notes: [`Metode: ${paymentMethod}`, reference ? `Referensi: ${reference}` : '', notes].filter(Boolean).join(' | '),
          receiptDocument: null,
          createdBy: req.user.id,
        },
        { transaction }
      );
      await record.update(
        {
          refundDueAmount: '0.00',
          refundPaidAmount: amount.toFixed(2),
          refundStatus: 'REFUNDED',
          refundPaidAt: paidAt,
          refundPaymentMethod: paymentMethod,
          refundReference: reference || null,
          refundNotes: notes || null,
        },
        { transaction }
      );
      await auditService.log(
        {
          userId: req.user.id,
          action: AuditAction.UPDATE,
          entity: 'SaleReturnRefund',
          entityId: record.id,
          before,
          after: record.toJSON(),
          ip: req.ip || req.socket.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
        },
        transaction
      );
      await transaction.commit();

      socketService.broadcastDataRefresh('returns');
      socketService.broadcastDataRefresh('expense');
      socketService.broadcastDataRefresh('finance');
      return successResponse(res, record, 'Refund retur berhasil dicatat', 200);
    } catch (error) {
      if (!(transaction as any).finished) await transaction.rollback();
      return next(error);
    }
  },

  async resend(req: Request, res: Response, next: NextFunction) {
    const transaction = await sequelize.transaction();
    try {
      if (!req.user) throw new AppError('Authentication required', 401);

      const record = await SaleReturn.findByPk(req.params.id, {
        include: [{ model: SaleReturnItem, as: 'items' }],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!record) throw new AppError('Data retur tidak ditemukan', 404);
      await ensureLegacyFinalizationAllowed(record.id, transaction);
      if (record.status !== SaleReturnStatus.ITEM_RECEIVED) {
        throw new AppError('Retur belum berada pada tahap inspeksi', 400);
      }

      const payloadItems = parseItemsPayload(req.body.items);
      if (!payloadItems.length) throw new AppError('Detail item kirim ulang wajib diisi', 400);

      const resendShippingService = String(req.body.resendShippingService || '').trim();
      const resendShippingCost = Number(req.body.resendShippingCost || 0);
      if (!resendShippingService) {
        throw new AppError('Jasa pengiriman ulang wajib dipilih', 400);
      }
      if (resendShippingCost < 0) {
        throw new AppError('Biaya pengiriman ulang tidak valid', 400);
      }

      const returnItems = (record.items || []) as SaleReturnItem[];
      const itemsById = new Map<string, SaleReturnItem>(returnItems.map((item) => [item.id, item]));

      for (const item of payloadItems) {
        const returnItem = itemsById.get(String(item.returnItemId || ''));
        if (!returnItem) throw new AppError('Item retur tidak ditemukan', 400);

        const qtyReceived = Number(item.qtyReceived || 0);
        const replacementQty = Number(item.replacementQty || qtyReceived);
        if (!Number.isInteger(qtyReceived) || qtyReceived <= 0 || qtyReceived > returnItem.qtyRequested) {
          throw new AppError('Qty diterima untuk kirim ulang tidak valid', 400);
        }
        if (!Number.isInteger(replacementQty) || replacementQty <= 0) {
          throw new AppError('Qty pengganti tidak valid', 400);
        }

        const replacementProductId = String(item.replacementProductId || returnItem.productId);
        const replacementVariantName =
          item.replacementVariantName !== undefined ? String(item.replacementVariantName || '') || null : returnItem.variantName;

        const { product, variant } = await resolveReplacementStock({
          productId: replacementProductId,
          variantName: replacementVariantName,
          qty: replacementQty,
          transaction,
        });

        const stockBefore = product.stock;
        await product.update({ stock: product.stock - replacementQty }, { transaction });

        if (variant) {
          await variant.update({ stock: variant.stock - replacementQty }, { transaction });
        }

        await StockMovement.create(
          {
            productId: replacementProductId,
            type: MovementType.OUT,
            quantity: replacementQty,
            stockBefore,
            stockAfter: stockBefore - replacementQty,
            reference: `RETURN_RESEND:${record.returnNumber}`,
            notes: `Pengiriman pengganti retur${replacementVariantName ? ` (Varian: ${replacementVariantName})` : ''}`,
            createdBy: req.user.id,
          },
          { transaction }
        );

        await returnItem.update(
          {
            qtyReceived,
            resolution: SaleReturnDecision.RESEND,
            inspectionResult: ReturnInspectionResult.NOT_GOOD,
            finalOutcome: SaleReturnFinalOutcome.WRITE_OFF,
            qtyWrittenOff: qtyReceived,
            replacementProductId,
            replacementVariantName,
            replacementQty,
          },
          { transaction }
        );
      }

      if (resendShippingCost > 0) {
        await Expense.create(
          {
            category: 'SHIPPING',
            description: `Ongkir kirim ulang retur ${record.returnNumber}`,
            amount: resendShippingCost.toFixed(2),
            expenseDate: new Date(),
            notes: `Jasa kirim: ${resendShippingService}`,
            receiptDocument: null,
            createdBy: req.user.id,
          },
          { transaction }
        );
      }

      const before = record.toJSON();
      await record.update(
        {
          status: SaleReturnStatus.RESENT,
          inspectionDecision: SaleReturnDecision.RESEND,
          inspectionResult: ReturnInspectionResult.NOT_GOOD,
          finalOutcome: SaleReturnFinalOutcome.RESEND_UNIT,
          inspectionNotes: String(req.body.inspectionNotes || '').trim() || null,
          processedBy: req.user.id,
          processedAt: new Date(),
          resendShippingService,
          resendShippingCost: resendShippingCost.toFixed(2),
          financialImpactAmount: resendShippingCost.toFixed(2),
        },
        { transaction }
      );

      await auditService.log(
        {
          userId: req.user.id,
          action: AuditAction.UPDATE,
          entity: 'SaleReturn',
          entityId: record.id,
          before,
          after: record.toJSON(),
          ip: req.ip || req.socket.remoteAddress || '',
          userAgent: req.headers['user-agent'] || '',
        },
        transaction
      );

      await transaction.commit();
      await notifyWebsiteReturnStatus(record, 'Barang pengganti sudah diproses untuk pengiriman ulang.');
      socketService.broadcastDataRefresh('returns');
      socketService.broadcastDataRefresh('stock');
      socketService.broadcastDataRefresh('expense');
      socketService.broadcastDataRefresh('finance');

      return successResponse(res, record, 'Pengiriman pengganti berhasil diproses', 200);
    } catch (error) {
      await transaction.rollback();
      return next(error);
    }
  },
};

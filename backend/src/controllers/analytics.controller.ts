import { Request, Response, NextFunction } from 'express';
import { Op, QueryTypes } from 'sequelize';
import { sequelize } from '../config/database';
import {
  Complaint,
  ComplaintStatus,
  BankBookEntry,
  BankBookEntryStatus,
  DisplayRequestStatus,
  DisplayRequestType,
  DisplayReturn,
  DisplayReturnStatus,
  DisplayStockRequest,
  ChangeRequest,
  InventoryLoan,
  InventoryLoanStatus,
  Expense,
  OtherIncome,
  Purchase,
  PurchaseStatus,
  ReturnTicket,
  ReturnTicketStatus,
  Sale,
  SaleReturn,
  SaleReturnStatus,
  Settlement,
  SettlementRequest,
  SettlementRequestStatus,
} from '../models';
import { successResponse } from '../utils/response';
import { createPlatformNameResolver } from '../utils/platformName';
import { formatRegionLabel } from '../utils/regionLabel';
import { isUserLikeRole } from '../utils/roles';

type RegionLevel = 'province' | 'regency' | 'district' | 'village';

const regionConfig: Record<RegionLevel, { saleColumn: string; table: string; alias: string }> = {
  province: { saleColumn: 'shippingProvinceId', table: 'provinsi', alias: 'r' },
  regency: { saleColumn: 'shippingRegencyId', table: 'kabupaten', alias: 'r' },
  district: { saleColumn: 'shippingDistrictId', table: 'kecamatan', alias: 'r' },
  village: { saleColumn: 'shippingVillageId', table: 'kelurahan', alias: 'r' },
};

const regionLabels: Record<RegionLevel, string> = {
  province: 'provinsi',
  regency: 'kabupaten/kota',
  district: 'kecamatan',
  village: 'kelurahan/desa',
};

function parseRegionLevel(value: unknown): RegionLevel | null {
  const level = String(value || '') as RegionLevel;
  return regionConfig[level] ? level : null;
}

function normalizeDate(value: unknown, fallback: string) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}

function getDefaultDateRange(req: Request) {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    startDate: normalizeDate(req.query.startDate, firstDay.toISOString().slice(0, 10)),
    endDate: normalizeDate(req.query.endDate, now.toISOString().slice(0, 10)),
  };
}

function getScope(req: Request) {
  const level = parseRegionLevel(req.query.scopeLevel);
  const parsedId = Number(req.query.scopeRegionId);
  const regionId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
  return { level, regionId };
}

function extractPostalCode(value: unknown) {
  return String(value || '').match(/\b\d{5}\b/)?.[0] || null;
}

function buildCreatedAtFilter(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return undefined;

  const filter: Record<symbol, Date> = {} as Record<symbol, Date>;
  if (startDate) {
    filter[Op.gte] = new Date(`${startDate}T00:00:00.000Z`);
  }
  if (endDate) {
    filter[Op.lte] = new Date(`${endDate}T23:59:59.999Z`);
  }

  return filter;
}

function buildDateOnlyFilter(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return undefined;

  return {
    ...(startDate ? { [Op.gte]: startDate } : {}),
    ...(endDate ? { [Op.lte]: endDate } : {}),
  };
}

export const analyticsController = {
  async getOperationalSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const createdAt = buildCreatedAtFilter(startDate, endDate);
      const dateOnly = buildDateOnlyFilter(startDate, endDate);
      const roleName = req.user?.roleName || '';
      const isUserRole = isUserLikeRole(roleName);

      const complaintWhere: any = {};
      const returnWhere: any = {};
      const ticketWhere: any = {};
      const loanWhere: any = {};
      const purchaseWhere: any = {};
      const settlementWhere: any = {};
      const settlementRequestWhere: any = {};
      const expenseWhere: any = {};
      const otherIncomeWhere: any = {};
      const bankBookWhere: any = {};
      const approvalWhere: any = {};
      const stockMovementWhere: any = {};
      const displayRequestWhere: any = {};
      const displayReturnWhere: any = {};
      const saleWhere: any = { isInitialBalance: false };
      const returnFinancialWhere: any = { status: SaleReturnStatus.DAMAGED, processedAt: { [Op.ne]: null } };
      const paidReturnWhere: any = { refundStatus: 'REFUNDED', refundPaidAt: { [Op.ne]: null } };
      const refundDueWhere: any = { status: SaleReturnStatus.DAMAGED, refundStatus: 'PENDING' };

      if (createdAt) {
        complaintWhere.complaintDate = dateOnly;
        returnWhere.requestDate = dateOnly;
        ticketWhere.createdAt = createdAt;
        approvalWhere.createdAt = createdAt;
        stockMovementWhere.createdAt = createdAt;
        displayRequestWhere.createdAt = createdAt;
        displayReturnWhere.letterDate = dateOnly;
        saleWhere.saleDate = dateOnly;
        returnFinancialWhere.processedAt = createdAt;
        paidReturnWhere.refundPaidAt = createdAt;
        loanWhere.loanDate = {
          ...(startDate ? { [Op.gte]: startDate } : {}),
          ...(endDate ? { [Op.lte]: endDate } : {}),
        };
        purchaseWhere.purchaseDate = {
          ...(startDate ? { [Op.gte]: new Date(`${startDate}T00:00:00.000Z`) } : {}),
          ...(endDate ? { [Op.lte]: new Date(`${endDate}T23:59:59.999Z`) } : {}),
        };
        settlementWhere.settlementDate = {
          ...(startDate ? { [Op.gte]: startDate } : {}),
          ...(endDate ? { [Op.lte]: endDate } : {}),
        };
        settlementRequestWhere.settlementDate = settlementWhere.settlementDate;
        expenseWhere.expenseDate = settlementWhere.settlementDate;
        otherIncomeWhere.transactionDate = settlementWhere.settlementDate;
        bankBookWhere.startDate = settlementWhere.settlementDate;
      }

      if (isUserRole && req.user?.id) {
        complaintWhere.createdBy = req.user.id;
        returnWhere.requestedBy = req.user.id;
        ticketWhere.createdBy = req.user.id;
        loanWhere.createdBy = req.user.id;
        purchaseWhere.createdBy = req.user.id;
        settlementWhere.createdBy = req.user.id;
        settlementRequestWhere.requestedBy = req.user.id;
        expenseWhere.createdBy = req.user.id;
        otherIncomeWhere.createdBy = req.user.id;
        bankBookWhere.createdBy = req.user.id;
        approvalWhere.requestedBy = req.user.id;
        stockMovementWhere.createdBy = req.user.id;
        displayRequestWhere.requestedBy = req.user.id;
        displayReturnWhere.createdBy = req.user.id;
        saleWhere.createdBy = req.user.id;
        returnFinancialWhere.requestedBy = req.user.id;
        paidReturnWhere.requestedBy = req.user.id;
        refundDueWhere.requestedBy = req.user.id;
      }

      const [
        complaintRows,
        returnRows,
        ticketRows,
        overdueTicketCount,
        saleStatusRows,
        loanRows,
        loanUnitRows,
        purchaseRows,
        purchaseCount,
        purchaseAmount,
        purchaseUnitRows,
        settlementRequestRows,
        settlementCount,
        settlementNetAmount,
        settlementDeductionAmount,
        expenseCount,
        expenseAmount,
        otherIncomeCount,
        otherIncomeAmount,
        bankBookRows,
        bankBookDifferenceAmount,
        approvalRows,
        stockMovementRows,
        stockSummaryRows,
        displayRequestRows,
        displayReturnRows,
        returnCreditAmount,
        receivableCreditAmount,
        refundDueOutstanding,
        refundPaidInPeriod,
      ] = await Promise.all([
        Complaint.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: complaintWhere,
          group: ['status'],
          raw: true,
        }),
        SaleReturn.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: returnWhere,
          group: ['status'],
          raw: true,
        }),
        ReturnTicket.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: ticketWhere,
          group: ['status'],
          raw: true,
        }),
        ReturnTicket.count({
          where: {
            ...ticketWhere,
            deadlineAt: { [Op.lt]: new Date() },
            status: { [Op.notIn]: [ReturnTicketStatus.COMPLETED, ReturnTicketStatus.REJECTED] },
          },
        }),
        Sale.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: saleWhere,
          group: ['status'],
          raw: true,
        }),
        InventoryLoan.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: loanWhere,
          group: ['status'],
          raw: true,
        }),
        sequelize.query(
          `
            SELECT
              COALESCE(SUM(ili.quantity), 0) AS totalUnits,
              COALESCE(SUM(CASE WHEN il.status = 'BORROWED' THEN ili.quantity ELSE 0 END), 0) AS borrowedUnits,
              COALESCE(SUM(CASE WHEN il.status = 'RETURNED' THEN ili.quantity ELSE 0 END), 0) AS returnedUnits
            FROM inventory_loan_items ili
            INNER JOIN inventory_loans il ON il.id = ili.loan_id
            WHERE 1 = 1
              ${startDate ? 'AND il.loan_date >= :startDate' : ''}
              ${endDate ? 'AND il.loan_date <= :endDate' : ''}
              ${isUserRole && req.user?.id ? 'AND il.created_by = :userId' : ''}
          `,
          {
            type: QueryTypes.SELECT,
            replacements: { startDate, endDate, userId: req.user?.id },
          }
        ),
        Purchase.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: purchaseWhere,
          group: ['status'],
          raw: true,
        }),
        Purchase.count({ where: purchaseWhere }),
        Purchase.sum('totalAmount', { where: { ...purchaseWhere, status: PurchaseStatus.COMPLETED } }),
        sequelize.query(
          `
            SELECT
              COALESCE(SUM(pi.quantity), 0) AS totalUnits,
              COUNT(pi.id) AS itemLines,
              COUNT(DISTINCT pi.productId) AS productCount
            FROM purchase_items pi
            INNER JOIN purchases p ON p.id = pi.purchaseId
            WHERE 1 = 1
              AND p.status = 'COMPLETED'
              ${startDate ? 'AND DATE(p.purchaseDate) >= :startDate' : ''}
              ${endDate ? 'AND DATE(p.purchaseDate) <= :endDate' : ''}
              ${isUserRole && req.user?.id ? 'AND p.createdBy = :userId' : ''}
          `,
          {
            type: QueryTypes.SELECT,
            replacements: { startDate, endDate, userId: req.user?.id },
          }
        ),
        SettlementRequest.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: settlementRequestWhere,
          group: ['status'],
          raw: true,
        }),
        Settlement.count({ where: settlementWhere }),
        Settlement.sum('netAmount', { where: settlementWhere }),
        Settlement.sum('deductionAmount', { where: settlementWhere }),
        Expense.count({ where: expenseWhere }),
        Expense.sum('amount', { where: expenseWhere }),
        OtherIncome.count({ where: otherIncomeWhere }),
        OtherIncome.sum('amount', { where: otherIncomeWhere }),
        BankBookEntry.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: bankBookWhere,
          group: ['status'],
          raw: true,
        }),
        BankBookEntry.sum('differenceAmount', { where: bankBookWhere }),
        ChangeRequest.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: approvalWhere,
          group: ['status'],
          raw: true,
        }),
        sequelize.query(
          `
            SELECT type, COUNT(*) AS count, COALESCE(SUM(quantity), 0) AS quantity
            FROM stock_movements
            WHERE 1 = 1
              ${startDate ? 'AND createdAt >= :startAt' : ''}
              ${endDate ? 'AND createdAt <= :endAt' : ''}
              ${isUserRole && req.user?.id ? 'AND createdBy = :userId' : ''}
            GROUP BY type
          `,
          {
            type: QueryTypes.SELECT,
            replacements: {
              startAt: startDate ? `${startDate}T00:00:00.000Z` : null,
              endAt: endDate ? `${endDate}T23:59:59.999Z` : null,
              userId: req.user?.id,
            },
          }
        ),
        sequelize.query(
          `
            SELECT
              (SELECT COUNT(*) FROM products WHERE isActive = 1) AS activeProducts,
              (SELECT COUNT(*) FROM products WHERE isActive = 0) AS inactiveProducts,
              (SELECT COUNT(*) FROM products WHERE isActive = 1 AND stock <= minStock) AS lowStockProducts,
              (SELECT COUNT(*) FROM products WHERE isActive = 1 AND stock <= 0) AS outOfStockProducts,
              (SELECT COALESCE(SUM(stock), 0) FROM products WHERE isActive = 1) AS onlineUnits,
              (SELECT COALESCE(SUM(stock), 0) FROM product_variants) AS variantUnits,
              (SELECT COALESCE(SUM(stock), 0) FROM product_location_stocks WHERE location = 'CENTER') AS centerUnits
          `,
          { type: QueryTypes.SELECT }
        ),
        DisplayStockRequest.findAll({
          attributes: ['status', 'type', [sequelize.fn('COUNT', sequelize.col('id')), 'count'], [sequelize.fn('SUM', sequelize.col('quantity')), 'quantity']],
          where: displayRequestWhere,
          group: ['status', 'type'],
          raw: true,
        }),
        DisplayReturn.findAll({
          attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
          where: displayReturnWhere,
          group: ['status'],
          raw: true,
        }),
        SaleReturn.sum('returnCreditAmount', { where: returnFinancialWhere }),
        SaleReturn.sum('receivableCreditAmount', { where: returnFinancialWhere }),
        SaleReturn.sum('refundDueAmount', { where: refundDueWhere }),
        SaleReturn.sum('refundPaidAmount', { where: paidReturnWhere }),
      ]);

      const complaints = {
        total: 0,
        active: 0,
        pendingReview: 0,
        acceptedByTcp: 0,
        replacementShipped: 0,
        waitingUserConfirmation: 0,
        waitingUserDeliveryConfirmation: 0,
        monitoringCustomerConfirmation: 0,
        followUpRequired: 0,
        completed: 0,
        convertedToReturn: 0,
        rejected: 0,
      };

      for (const row of complaintRows as any[]) {
        const count = Number(row.count || 0);
        complaints.total += count;

        switch (row.status as ComplaintStatus) {
          case ComplaintStatus.PENDING_TCP_REVIEW:
            complaints.pendingReview = count;
            complaints.active += count;
            break;
          case ComplaintStatus.ACCEPTED_BY_TCP:
            complaints.acceptedByTcp = count;
            complaints.active += count;
            break;
          case ComplaintStatus.REPLACEMENT_SHIPPED:
            complaints.replacementShipped = count;
            complaints.active += count;
            break;
          case ComplaintStatus.WAITING_USER_CONFIRMATION:
            complaints.waitingUserConfirmation = count;
            complaints.active += count;
            break;
          case ComplaintStatus.WAITING_USER_DELIVERY_CONFIRMATION:
            complaints.waitingUserDeliveryConfirmation = count;
            complaints.active += count;
            break;
          case ComplaintStatus.MONITORING_CUSTOMER_CONFIRMATION:
            complaints.monitoringCustomerConfirmation = count;
            complaints.active += count;
            break;
          case ComplaintStatus.FOLLOW_UP_REQUIRED:
            complaints.followUpRequired = count;
            complaints.active += count;
            break;
          case ComplaintStatus.COMPLETED:
            complaints.completed = count;
            break;
          case ComplaintStatus.CONVERTED_TO_RETURN:
            complaints.convertedToReturn = count;
            break;
          case ComplaintStatus.REJECTED_BY_TCP:
            complaints.rejected = count;
            break;
        }
      }

      const returns = {
        total: 0,
        active: 0,
        pendingReview: 0,
        waitingItemReturn: 0,
        itemReceived: 0,
        restocked: 0,
        damaged: 0,
        resent: 0,
        completed: 0,
        rejected: 0,
      };

      for (const row of returnRows as any[]) {
        const count = Number(row.count || 0);
        returns.total += count;

        switch (row.status as SaleReturnStatus) {
          case SaleReturnStatus.PENDING_REVIEW:
            returns.pendingReview = count;
            returns.active += count;
            break;
          case SaleReturnStatus.WAITING_ITEM_RETURN:
            returns.waitingItemReturn = count;
            returns.active += count;
            break;
          case SaleReturnStatus.ITEM_RECEIVED:
            returns.itemReceived = count;
            returns.active += count;
            break;
          case SaleReturnStatus.RESTOCKED:
            returns.restocked = count;
            break;
          case SaleReturnStatus.DAMAGED:
            returns.damaged = count;
            break;
          case SaleReturnStatus.RESENT:
            returns.resent = count;
            break;
          case SaleReturnStatus.COMPLETED:
            returns.completed = count;
            break;
          case SaleReturnStatus.REJECTED:
            returns.rejected = count;
            break;
        }
      }

      const display = {
        requests: { total: 0, pending: 0, approved: 0, rejected: 0, totalUnits: 0, stockInUnits: 0, stockOutUnits: 0, adjustmentUnits: 0 },
        returns: { total: 0, active: 0, draft: 0, readyToSend: 0, sent: 0, received: 0, completed: 0, cancelled: 0 },
      };
      for (const row of displayRequestRows as any[]) {
        const count = Number(row.count || 0);
        const quantity = Number(row.quantity || 0);
        display.requests.total += count;
        display.requests.totalUnits += quantity;
        switch (row.status as DisplayRequestStatus) {
          case DisplayRequestStatus.PENDING: display.requests.pending += count; break;
          case DisplayRequestStatus.APPROVED: display.requests.approved += count; break;
          case DisplayRequestStatus.REJECTED: display.requests.rejected += count; break;
        }
        switch (row.type as DisplayRequestType) {
          case DisplayRequestType.STOCK_IN: display.requests.stockInUnits += quantity; break;
          case DisplayRequestType.STOCK_OUT: display.requests.stockOutUnits += quantity; break;
          case DisplayRequestType.ADJUSTMENT: display.requests.adjustmentUnits += quantity; break;
        }
      }
      for (const row of displayReturnRows as any[]) {
        const count = Number(row.count || 0);
        display.returns.total += count;
        switch (row.status as DisplayReturnStatus) {
          case DisplayReturnStatus.DRAFT: display.returns.draft = count; display.returns.active += count; break;
          case DisplayReturnStatus.READY_TO_SEND: display.returns.readyToSend = count; display.returns.active += count; break;
          case DisplayReturnStatus.SENT: display.returns.sent = count; display.returns.active += count; break;
          case DisplayReturnStatus.RECEIVED: display.returns.received = count; display.returns.active += count; break;
          case DisplayReturnStatus.COMPLETED: display.returns.completed = count; break;
          case DisplayReturnStatus.CANCELLED: display.returns.cancelled = count; break;
        }
      }

      const tickets = {
        total: 0,
        active: 0,
        open: 0,
        inDiscussion: 0,
        decisionFinalized: 0,
        waitingTcpExecution: 0,
        tcpExecuting: 0,
        overdue: 0,
        completed: 0,
        rejected: 0,
      };

      for (const row of ticketRows as any[]) {
        const count = Number(row.count || 0);
        tickets.total += count;

        switch (row.status as ReturnTicketStatus) {
          case ReturnTicketStatus.OPEN:
            tickets.open = count;
            tickets.active += count;
            break;
          case ReturnTicketStatus.IN_DISCUSSION:
            tickets.inDiscussion = count;
            tickets.active += count;
            break;
          case ReturnTicketStatus.DECISION_FINALIZED:
            tickets.decisionFinalized = count;
            tickets.active += count;
            break;
          case ReturnTicketStatus.WAITING_TCP_EXECUTION:
            tickets.waitingTcpExecution = count;
            tickets.active += count;
            break;
          case ReturnTicketStatus.TCP_EXECUTING:
            tickets.tcpExecuting = count;
            tickets.active += count;
            break;
          case ReturnTicketStatus.OVERDUE:
            tickets.overdue = count;
            tickets.active += count;
            break;
          case ReturnTicketStatus.COMPLETED:
            tickets.completed = count;
            break;
          case ReturnTicketStatus.REJECTED:
            tickets.rejected = count;
            break;
        }
      }
      tickets.overdue = Number(overdueTicketCount || 0);

      const sales = {
        total: 0,
        awaitingProcessing: 0,
        processed: 0,
        settled: 0,
        completed: 0,
        cancelled: 0,
        rejected: 0,
      };
      for (const row of saleStatusRows as any[]) {
        const count = Number(row.count || 0);
        sales.total += count;
        switch (String(row.status || '')) {
          case 'PENDING':
          case 'WAITING_APPROVAL':
          case 'APPROVED':
            sales.awaitingProcessing += count;
            break;
          case 'PROCESSED':
            sales.processed = count;
            break;
          case 'SETTLED':
            sales.settled = count;
            break;
          case 'COMPLETED':
            sales.completed = count;
            break;
          case 'CANCELLED':
            sales.cancelled = count;
            break;
          case 'REJECTED':
            sales.rejected = count;
            break;
        }
      }

      const inventoryLoans = {
        total: 0,
        active: 0,
        borrowed: 0,
        returned: 0,
        cancelled: 0,
        totalUnits: 0,
        borrowedUnits: 0,
        returnedUnits: 0,
      };

      for (const row of loanRows as any[]) {
        const count = Number(row.count || 0);
        inventoryLoans.total += count;

        switch (row.status as InventoryLoanStatus) {
          case InventoryLoanStatus.BORROWED:
            inventoryLoans.borrowed = count;
            inventoryLoans.active += count;
            break;
          case InventoryLoanStatus.RETURNED:
            inventoryLoans.returned = count;
            break;
          case InventoryLoanStatus.CANCELLED:
            inventoryLoans.cancelled = count;
            break;
        }
      }

      const loanUnits = (loanUnitRows as any[])[0] || {};
      inventoryLoans.totalUnits = Number(loanUnits.totalUnits || 0);
      inventoryLoans.borrowedUnits = Number(loanUnits.borrowedUnits || 0);
      inventoryLoans.returnedUnits = Number(loanUnits.returnedUnits || 0);

      const purchases = {
        total: Number(purchaseCount || 0),
        amount: Number(purchaseAmount || 0),
        totalUnits: 0,
        itemLines: 0,
        productCount: 0,
        pending: 0,
        completed: 0,
        cancelled: 0,
      };

      const purchaseUnits = (purchaseUnitRows as any[])[0] || {};
      purchases.totalUnits = Number(purchaseUnits.totalUnits || 0);
      purchases.itemLines = Number(purchaseUnits.itemLines || 0);
      purchases.productCount = Number(purchaseUnits.productCount || 0);

      for (const row of purchaseRows as any[]) {
        const count = Number(row.count || 0);
        switch (row.status as PurchaseStatus) {
          case PurchaseStatus.PENDING:
            purchases.pending = count;
            break;
          case PurchaseStatus.COMPLETED:
            purchases.completed = count;
            break;
          case PurchaseStatus.CANCELLED:
            purchases.cancelled = count;
            break;
        }
      }

      const settlementRequests = {
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
      };

      for (const row of settlementRequestRows as any[]) {
        const count = Number(row.count || 0);
        settlementRequests.total += count;
        switch (row.status as SettlementRequestStatus) {
          case SettlementRequestStatus.PENDING:
            settlementRequests.pending = count;
            break;
          case SettlementRequestStatus.APPROVED:
            settlementRequests.approved = count;
            break;
          case SettlementRequestStatus.REJECTED:
            settlementRequests.rejected = count;
            break;
        }
      }

      const settlements = {
        total: Number(settlementCount || 0),
        netAmount: Number(settlementNetAmount || 0),
        deductionAmount: Number(settlementDeductionAmount || 0),
        requests: settlementRequests,
      };

      const finance = {
        expenses: {
          total: Number(expenseCount || 0),
          amount: Number(expenseAmount || 0),
        },
        otherIncome: {
          total: Number(otherIncomeCount || 0),
          amount: Number(otherIncomeAmount || 0),
        },
        bankBook: {
          total: 0,
          matched: 0,
          cancelled: 0,
          differenceAmount: Number(bankBookDifferenceAmount || 0),
        },
      };

      for (const row of bankBookRows as any[]) {
        const count = Number(row.count || 0);
        finance.bankBook.total += count;
        switch (row.status as BankBookEntryStatus) {
          case BankBookEntryStatus.MATCHED:
            finance.bankBook.matched = count;
            break;
          case BankBookEntryStatus.CANCELLED:
            finance.bankBook.cancelled = count;
            break;
        }
      }

      const approvals = {
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
      };

      for (const row of approvalRows as any[]) {
        const count = Number(row.count || 0);
        approvals.total += count;
        switch (String(row.status || '')) {
          case 'PENDING':
            approvals.pending = count;
            break;
          case 'APPROVED':
            approvals.approved = count;
            break;
          case 'REJECTED':
            approvals.rejected = count;
            break;
        }
      }

      const stockMovements = {
        total: 0,
        in: 0,
        out: 0,
        adjustment: 0,
        inUnits: 0,
        outUnits: 0,
        adjustmentUnits: 0,
      };

      for (const row of stockMovementRows as any[]) {
        const count = Number(row.count || 0);
        const quantity = Number(row.quantity || 0);
        stockMovements.total += count;
        switch (String(row.type || '')) {
          case 'IN':
            stockMovements.in = count;
            stockMovements.inUnits = quantity;
            break;
          case 'OUT':
            stockMovements.out = count;
            stockMovements.outUnits = quantity;
            break;
          case 'ADJUSTMENT':
            stockMovements.adjustment = count;
            stockMovements.adjustmentUnits = quantity;
            break;
        }
      }

      const stockRow = (stockSummaryRows as any[])[0] || {};
      const stock = {
        activeProducts: Number(stockRow.activeProducts || 0),
        inactiveProducts: Number(stockRow.inactiveProducts || 0),
        lowStockProducts: Number(stockRow.lowStockProducts || 0),
        outOfStockProducts: Number(stockRow.outOfStockProducts || 0),
        onlineUnits: Number(stockRow.onlineUnits || 0),
        variantUnits: Number(stockRow.variantUnits || 0),
        centerUnits: Number(stockRow.centerUnits || 0),
        movements: stockMovements,
      };

      return successResponse(
        res,
        {
          period: startDate || endDate ? { startDate: startDate || null, endDate: endDate || null } : null,
          complaints,
          returns,
        display,
          tickets,
          sales,
          inventoryLoans,
          stock,
          purchases,
          settlements,
          finance: {
            ...finance,
            returnAccounting: {
              creditAmount: Number(returnCreditAmount || 0),
              receivableCreditAmount: Number(receivableCreditAmount || 0),
              refundDueOutstanding: Number(refundDueOutstanding || 0),
              refundPaidInPeriod: Number(refundPaidInPeriod || 0),
            },
          },
          approvals,
        },
        'Operational analytics retrieved successfully',
        200
      );
    } catch (error) {
      return next(error);
    }
  },

  async getSalesAnalytics(req: Request, res: Response, next: NextFunction) {
    try {
      const { startDate, endDate } = getDefaultDateRange(req);
      const regionLevel = parseRegionLevel(req.query.regionLevel) || 'province';
      const { level: scopeLevel, regionId: scopeRegionId } = getScope(req);
      const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
      const productSearch = String(req.query.productSearch || '').trim().slice(0, 100);
      const region = regionConfig[regionLevel];

      const replacements = {
        startDate,
        endDate,
        limit,
        scopeRegionId,
        productSearch: `%${productSearch}%`,
      };
      const scopeWhere = (saleAlias: string) => (
        scopeLevel && scopeRegionId
          ? `AND ${saleAlias}.${regionConfig[scopeLevel].saleColumn} = :scopeRegionId`
          : ''
      );
      const activeSaleWhere = (saleAlias: string) => `
        ${saleAlias}.isInitialBalance = 0
        AND ${saleAlias}.status NOT IN ('CANCELLED', 'REJECTED')
        AND DATE(${saleAlias}.saleDate) BETWEEN :startDate AND :endDate
        ${scopeWhere(saleAlias)}
      `;

      const returnSaleWhere = (saleAlias: string) => `
        ${saleAlias}.isInitialBalance = 0
        AND ${saleAlias}.status NOT IN ('CANCELLED', 'REJECTED')
        ${scopeLevel && scopeRegionId
          ? `AND ${saleAlias}.${regionConfig[scopeLevel].saleColumn} = :scopeRegionId`
          : ''}
      `;
      const returnItemWhere = (saleAlias: string) => `
        sr.status = '${SaleReturnStatus.DAMAGED}'
        AND sr.processedAt IS NOT NULL
        AND DATE(sr.processedAt) BETWEEN :startDate AND :endDate
        AND ${returnSaleWhere(saleAlias)}
      `;
      const returnedVariantExpression = `CASE
        WHEN sri.variantName IS NOT NULL AND CHAR_LENGTH(TRIM(sri.variantName)) > 0
          THEN sri.variantName COLLATE utf8mb4_bin
        ELSE si.variantName COLLATE utf8mb4_bin
      END`;
      const componentNameExpression = `CASE
        WHEN si.component_name IS NOT NULL AND CHAR_LENGTH(TRIM(si.component_name)) > 0
          THEN si.component_name COLLATE utf8mb4_bin
        ELSE _utf8mb4'Komponen tanpa nama' COLLATE utf8mb4_bin
      END`;
      const productPerformanceSql = `
        SELECT
          performance.productId,
          SUM(performance.grossQuantitySold) AS grossQuantitySold,
          SUM(performance.quantityReturned) AS quantityReturned,
          SUM(performance.orderCount) AS orderCount,
          SUM(performance.grossRevenue) AS grossRevenue,
          SUM(performance.returnCreditAmount) AS returnCreditAmount,
          MAX(performance.lastSoldAt) AS lastSoldAt
        FROM (
          SELECT
            si.productId,
            SUM(si.quantity) AS grossQuantitySold,
            0 AS quantityReturned,
            COUNT(DISTINCT si.saleId) AS orderCount,
            SUM(si.subtotal) AS grossRevenue,
            0 AS returnCreditAmount,
            MAX(s.saleDate) AS lastSoldAt
          FROM sale_items si
          INNER JOIN sales s ON s.id = si.saleId
          WHERE ${activeSaleWhere('s')}
            AND si.item_type = 'PRODUCT'
            AND si.productId IS NOT NULL
          GROUP BY si.productId

          UNION ALL

          SELECT
            sri.productId,
            0 AS grossQuantitySold,
            SUM(COALESCE(sri.qtyWrittenOff, sri.qtyRequested)) AS quantityReturned,
            0 AS orderCount,
            0 AS grossRevenue,
            SUM((COALESCE(si.subtotal, 0) / NULLIF(si.quantity, 0)) * COALESCE(sri.qtyWrittenOff, sri.qtyRequested)) AS returnCreditAmount,
            NULL AS lastSoldAt
          FROM sale_return_items sri
          INNER JOIN sale_returns sr ON sr.id = sri.returnId
          INNER JOIN sale_items si ON si.id = sri.saleItemId
          INNER JOIN sales s ON s.id = sr.saleId
          WHERE ${returnItemWhere('s')}
          GROUP BY sri.productId
        ) AS performance
        GROUP BY performance.productId
      `;

      const [summaryRows, productRows, leastSoldProductRows, variantRows, regionRows, rawPlatformRows, masterPlatformRows, componentRows, regionReturnRows, platformReturnRows, saleStatusRows] = await Promise.all([
        sequelize.query(
          `
            SELECT
              (
                SELECT COUNT(DISTINCT s1.id)
                FROM sales s1
                WHERE ${activeSaleWhere('s1')}
              ) AS totalSales,
              (
                SELECT COALESCE(SUM(s2.totalAmount), 0)
                FROM sales s2
                WHERE ${activeSaleWhere('s2')}
              ) AS grossRevenue,
              (
                SELECT COALESCE(SUM(sr.returnCreditAmount), 0)
                FROM sale_returns sr
                INNER JOIN sales srSale ON srSale.id = sr.saleId
                WHERE ${returnItemWhere('srSale')}
              ) AS returnCreditAmount,
              (
                SELECT COALESCE(SUM(si2.quantity), 0)
                FROM sale_items si2
                INNER JOIN sales s3 ON s3.id = si2.saleId
                WHERE ${activeSaleWhere('s3')}
                  AND si2.item_type = 'PRODUCT'
              ) AS grossProductQuantitySold,
              (
                SELECT COALESCE(SUM(si2.quantity), 0)
                FROM sale_items si2
                INNER JOIN sales s3 ON s3.id = si2.saleId
                WHERE ${activeSaleWhere('s3')}
                  AND si2.item_type = 'COMPONENT'
              ) AS totalQuantitySold,
              (
                SELECT COUNT(DISTINCT si3.productId)
                FROM sale_items si3
                INNER JOIN sales s4 ON s4.id = si3.saleId
                WHERE ${activeSaleWhere('s4')}
                  AND si3.item_type = 'PRODUCT'
                  AND si3.productId IS NOT NULL
              ) AS totalProductsSold,
              (
                SELECT COUNT(DISTINCT CASE
                  WHEN CHAR_LENGTH(TRIM(si4.variantName)) > 0 THEN CONCAT(si4.productId, '::', si4.variantName)
                  ELSE NULL
                END)
                FROM sale_items si4
                INNER JOIN sales s5 ON s5.id = si4.saleId
                WHERE ${activeSaleWhere('s5')}
                  AND si4.item_type = 'PRODUCT'
                  AND si4.productId IS NOT NULL
              ) AS totalVariantsSold,
              (
                SELECT COALESCE(SUM(COALESCE(sri.qtyWrittenOff, sri.qtyRequested)), 0)
                FROM sale_return_items sri
                INNER JOIN sale_returns sr ON sr.id = sri.returnId
                INNER JOIN sales srSale ON srSale.id = sr.saleId
                WHERE ${returnItemWhere('srSale')}
              ) AS totalQuantityReturned,
              (
                SELECT COUNT(DISTINCT mapped2.id)
                FROM sales s6
                INNER JOIN ${region.table} mapped2
                  ON mapped2.id = s6.${region.saleColumn}
                  AND mapped2.isActive = 1
                WHERE ${activeSaleWhere('s6')}
              ) AS totalRegionsCovered,
              (
                SELECT COUNT(DISTINCT CASE WHEN mapped3.id IS NOT NULL THEN s7.id END)
                FROM sales s7
                LEFT JOIN ${region.table} mapped3
                  ON mapped3.id = s7.${region.saleColumn}
                  AND mapped3.isActive = 1
                WHERE ${activeSaleWhere('s7')}
              ) AS mappedSales
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              p.id AS productId,
              p.name AS productName,
              p.sku,
              COALESCE(performance.grossQuantitySold, 0) AS grossQuantitySold,
              COALESCE(performance.quantityReturned, 0) AS quantityReturned,
              COALESCE(performance.grossQuantitySold, 0) - COALESCE(performance.quantityReturned, 0) AS quantitySold,
              COALESCE(performance.orderCount, 0) AS orderCount,
              COALESCE(performance.grossRevenue, 0) AS grossRevenue,
              COALESCE(performance.returnCreditAmount, 0) AS returnCreditAmount,
              COALESCE(performance.grossRevenue, 0) - COALESCE(performance.returnCreditAmount, 0) AS revenue
            FROM products p
            INNER JOIN (${productPerformanceSql}) performance ON performance.productId = p.id
            ORDER BY quantitySold DESC, revenue DESC, p.name ASC
            LIMIT :limit
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              p.id AS productId,
              p.name AS productName,
              p.sku,
              p.stock AS stockOnHand,
              p.minStock,
              COALESCE(performance.grossQuantitySold, 0) - COALESCE(performance.quantityReturned, 0) AS quantitySold,
              COALESCE(performance.grossQuantitySold, 0) AS grossQuantitySold,
              COALESCE(performance.quantityReturned, 0) AS quantityReturned,
              COALESCE(performance.orderCount, 0) AS orderCount,
              COALESCE(performance.grossRevenue, 0) AS grossRevenue,
              COALESCE(performance.returnCreditAmount, 0) AS returnCreditAmount,
              COALESCE(performance.grossRevenue, 0) - COALESCE(performance.returnCreditAmount, 0) AS revenue,
              performance.lastSoldAt
            FROM products p
            LEFT JOIN (${productPerformanceSql}) performance ON performance.productId = p.id
            WHERE p.isActive = 1
              AND p.stock > 0
              AND (:productSearch = '%%' OR p.name LIKE :productSearch OR p.sku LIKE :productSearch)
            ORDER BY quantitySold ASC, revenue ASC, p.stock DESC, p.name ASC
            LIMIT :limit
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              p.id AS productId,
              p.name AS productName,
              p.sku,
              v.variantName,
              SUM(v.grossQuantitySold) - SUM(v.quantityReturned) AS quantitySold,
              SUM(v.grossQuantitySold) AS grossQuantitySold,
              SUM(v.quantityReturned) AS quantityReturned,
              SUM(v.orderCount) AS orderCount,
              SUM(v.grossRevenue) AS grossRevenue,
              SUM(v.returnCreditAmount) AS returnCreditAmount,
              SUM(v.grossRevenue) - SUM(v.returnCreditAmount) AS revenue
            FROM (
              SELECT
                si.productId,
                si.variantName,
                SUM(si.quantity) AS grossQuantitySold,
                0 AS quantityReturned,
                COUNT(DISTINCT si.saleId) AS orderCount,
                SUM(si.subtotal) AS grossRevenue,
                0 AS returnCreditAmount
              FROM sale_items si
              INNER JOIN sales s ON s.id = si.saleId
              WHERE ${activeSaleWhere('s')}
                AND si.item_type = 'PRODUCT'
                AND si.productId IS NOT NULL
                AND CHAR_LENGTH(TRIM(si.variantName)) > 0
              GROUP BY si.productId, si.variantName

              UNION ALL

              SELECT
                sri.productId,
                ${returnedVariantExpression} AS variantName,
                0 AS grossQuantitySold,
                SUM(COALESCE(sri.qtyWrittenOff, sri.qtyRequested)) AS quantityReturned,
                0 AS orderCount,
                0 AS grossRevenue,
                SUM((COALESCE(si.subtotal, 0) / NULLIF(si.quantity, 0)) * COALESCE(sri.qtyWrittenOff, sri.qtyRequested)) AS returnCreditAmount
              FROM sale_return_items sri
              INNER JOIN sale_returns sr ON sr.id = sri.returnId
              INNER JOIN sale_items si ON si.id = sri.saleItemId
              INNER JOIN sales s ON s.id = sr.saleId
              WHERE ${returnItemWhere('s')}
                AND CHAR_LENGTH(TRIM(${returnedVariantExpression})) > 0
              GROUP BY sri.productId, ${returnedVariantExpression}
            ) v
            INNER JOIN products p ON p.id = v.productId
            GROUP BY p.id, p.name, p.sku, v.variantName
            ORDER BY quantitySold DESC, revenue DESC
            LIMIT :limit
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              r.id AS regionId,
              r.label AS regionName,
              COUNT(DISTINCT s.id) AS orderCount,
              COALESCE(SUM(s.totalAmount), 0) AS grossRevenue,
              COALESCE(SUM(si.quantity), 0) AS quantityPurchased
            FROM sales s
            INNER JOIN ${region.table} ${region.alias}
              ON ${region.alias}.id = s.${region.saleColumn}
              AND ${region.alias}.isActive = 1
            LEFT JOIN (
              SELECT saleId, SUM(quantity) AS quantity
              FROM sale_items
              WHERE item_type = 'PRODUCT'
              GROUP BY saleId
            ) si ON si.saleId = s.id
            WHERE ${activeSaleWhere('s')}
            GROUP BY r.id, r.label
            ORDER BY orderCount DESC, grossRevenue DESC
            LIMIT :limit
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              s.platform AS platformName,
              COUNT(DISTINCT s.id) AS orderCount,
              COALESCE(SUM(s.totalAmount), 0) AS grossRevenue,
              COALESCE(SUM(si.quantity), 0) AS quantitySold
            FROM sales s
            LEFT JOIN (
              SELECT saleId, SUM(quantity) AS quantity
              FROM sale_items
              WHERE item_type = 'PRODUCT'
              GROUP BY saleId
            ) si ON si.saleId = s.id
            WHERE ${activeSaleWhere('s')}
            GROUP BY s.platform
            ORDER BY orderCount DESC, grossRevenue DESC
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `SELECT name FROM platforms WHERE isActive = 1 ORDER BY name ASC`,
          { type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              ${componentNameExpression} AS componentName,
              COALESCE(SUM(si.quantity), 0) AS quantitySold,
              COUNT(DISTINCT si.saleId) AS orderCount,
              COALESCE(SUM(si.subtotal), 0) AS revenue
            FROM sale_items si
            INNER JOIN sales s ON s.id = si.saleId
            WHERE ${activeSaleWhere('s')}
              AND si.item_type = 'COMPONENT'
            GROUP BY ${componentNameExpression}
            ORDER BY quantitySold DESC, revenue DESC
            LIMIT :limit
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              s.${region.saleColumn} AS regionId,
              r.label AS regionName,
              SUM(returnRecords.returnCreditAmount) AS returnCreditAmount,
              SUM(returnRecords.quantityReturned) AS quantityReturned
            FROM (
              SELECT
                sr.id,
                sr.saleId,
                sr.returnCreditAmount,
                COALESCE(SUM(COALESCE(sri.qtyWrittenOff, sri.qtyRequested)), 0) AS quantityReturned
              FROM sale_returns sr
              LEFT JOIN sale_return_items sri ON sri.returnId = sr.id
              WHERE sr.status = '${SaleReturnStatus.DAMAGED}'
                AND sr.processedAt IS NOT NULL
                AND DATE(sr.processedAt) BETWEEN :startDate AND :endDate
              GROUP BY sr.id, sr.saleId, sr.returnCreditAmount
            ) returnRecords
            INNER JOIN sales s ON s.id = returnRecords.saleId
            INNER JOIN ${region.table} r ON r.id = s.${region.saleColumn} AND r.isActive = 1
            WHERE ${returnSaleWhere('s')}
            GROUP BY s.${region.saleColumn}, r.label
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              s.platform AS platformName,
              SUM(returnRecords.returnCreditAmount) AS returnCreditAmount,
              SUM(returnRecords.quantityReturned) AS quantityReturned
            FROM (
              SELECT
                sr.id,
                sr.saleId,
                sr.returnCreditAmount,
                COALESCE(SUM(COALESCE(sri.qtyWrittenOff, sri.qtyRequested)), 0) AS quantityReturned
              FROM sale_returns sr
              LEFT JOIN sale_return_items sri ON sri.returnId = sr.id
              WHERE sr.status = '${SaleReturnStatus.DAMAGED}'
                AND sr.processedAt IS NOT NULL
                AND DATE(sr.processedAt) BETWEEN :startDate AND :endDate
              GROUP BY sr.id, sr.saleId, sr.returnCreditAmount
            ) returnRecords
            INNER JOIN sales s ON s.id = returnRecords.saleId
            WHERE ${returnSaleWhere('s')}
            GROUP BY s.platform
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT status, COUNT(*) AS count
            FROM sales
            WHERE isInitialBalance = 0
              AND DATE(saleDate) BETWEEN :startDate AND :endDate
              ${scopeWhere('sales')}
            GROUP BY status
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
      ]);

      const rawSummary = (summaryRows[0] || {}) as any;
      const totalSales = Number(rawSummary.totalSales || 0);
      const grossRevenue = Number(rawSummary.grossRevenue || 0);
      const returnCreditAmount = Number(rawSummary.returnCreditAmount || 0);
      // A return processed in this period can relate to an older sale, so the net
      // period impact can legitimately be negative; do not clamp the financial delta.
      const totalRevenue = grossRevenue - returnCreditAmount;
      const totalQuantityReturned = Number(rawSummary.totalQuantityReturned || 0);
      const totalQuantitySold = Number(rawSummary.grossProductQuantitySold || 0) - totalQuantityReturned;
      const totalComponentQuantitySold = Number(rawSummary.totalQuantitySold || 0);
      const mappedSales = Number(rawSummary.mappedSales || 0);
      const resolvePlatformName = createPlatformNameResolver(
        masterPlatformRows.map((row: any) => String(row.name))
      );
      const platformsByName = new Map<string, {
        platformName: string;
        orderCount: number;
        grossRevenue: number;
        returnCreditAmount: number;
        revenue: number;
        quantitySold: number;
        quantityReturned: number;
      }>();

      for (const row of rawPlatformRows as any[]) {
        const platformName = resolvePlatformName(row.platformName);
        const current = platformsByName.get(platformName) || {
          platformName,
          orderCount: 0,
          grossRevenue: 0,
          returnCreditAmount: 0,
          revenue: 0,
          quantitySold: 0,
          quantityReturned: 0,
        };
        current.orderCount += Number(row.orderCount || 0);
        current.grossRevenue += Number(row.grossRevenue || 0);
        current.quantitySold += Number(row.quantitySold || 0);
        platformsByName.set(platformName, current);
      }

      for (const row of platformReturnRows as any[]) {
        const platformName = resolvePlatformName(row.platformName);
        const current = platformsByName.get(platformName) || {
          platformName,
          orderCount: 0,
          grossRevenue: 0,
          returnCreditAmount: 0,
          revenue: 0,
          quantitySold: 0,
          quantityReturned: 0,
        };
        current.returnCreditAmount += Number(row.returnCreditAmount || 0);
        current.quantityReturned += Number(row.quantityReturned || 0);
        platformsByName.set(platformName, current);
      }

      for (const platform of platformsByName.values()) {
        platform.revenue = platform.grossRevenue - platform.returnCreditAmount;
        platform.quantitySold -= platform.quantityReturned;
      }

      const regionsById = new Map<number, {
        regionId: number;
        regionName: string;
        orderCount: number;
        grossRevenue: number;
        returnCreditAmount: number;
        revenue: number;
        grossQuantity: number;
        quantityReturned: number;
        quantityPurchased: number;
      }>();
      for (const row of regionRows as any[]) {
        const regionId = Number(row.regionId);
        regionsById.set(regionId, {
          regionId,
          regionName: formatRegionLabel(row.regionName),
          orderCount: Number(row.orderCount || 0),
          grossRevenue: Number(row.grossRevenue || 0),
          returnCreditAmount: 0,
          revenue: Number(row.grossRevenue || 0),
          grossQuantity: Number(row.quantityPurchased || 0),
          quantityReturned: 0,
          quantityPurchased: Number(row.quantityPurchased || 0),
        });
      }
      for (const row of regionReturnRows as any[]) {
        const regionId = Number(row.regionId);
        const current = regionsById.get(regionId) || {
          regionId,
          regionName: formatRegionLabel(row.regionName),
          orderCount: 0,
          grossRevenue: 0,
          returnCreditAmount: 0,
          revenue: 0,
          grossQuantity: 0,
          quantityReturned: 0,
          quantityPurchased: 0,
        };
        current.returnCreditAmount += Number(row.returnCreditAmount || 0);
        current.quantityReturned += Number(row.quantityReturned || 0);
        current.revenue = current.grossRevenue - current.returnCreditAmount;
        current.quantityPurchased = current.grossQuantity - current.quantityReturned;
        regionsById.set(regionId, current);
      }
      const topRegions = Array.from(regionsById.values())
        .sort((left, right) => right.orderCount - left.orderCount || right.revenue - left.revenue)
        .slice(0, limit);

      const salesWorkflow = {
        awaitingProcessing: 0,
        processed: 0,
        settled: 0,
        completed: 0,
        cancelled: 0,
        rejected: 0,
      };
      for (const row of saleStatusRows as any[]) {
        const count = Number(row.count || 0);
        switch (String(row.status || '')) {
          case 'PENDING':
          case 'WAITING_APPROVAL':
          case 'APPROVED':
            salesWorkflow.awaitingProcessing += count;
            break;
          case 'PROCESSED': salesWorkflow.processed = count; break;
          case 'SETTLED': salesWorkflow.settled = count; break;
          case 'COMPLETED': salesWorkflow.completed = count; break;
          case 'CANCELLED': salesWorkflow.cancelled = count; break;
          case 'REJECTED': salesWorkflow.rejected = count; break;
        }
      }

      const topPlatforms = Array.from(platformsByName.values())
        .sort((left, right) => right.orderCount - left.orderCount || right.revenue - left.revenue)
        .slice(0, limit)
        .map((platform) => ({
          ...platform,
          averageOrderValue: platform.orderCount > 0
            ? Math.round((platform.revenue / platform.orderCount) * 100) / 100
            : 0,
          revenueShare: totalSales > 0 && totalRevenue > 0
            ? Math.round((platform.revenue / totalRevenue) * 10000) / 100
            : 0,
        }));

      successResponse(
        res,
        {
          period: { startDate, endDate },
          regionLevel,
          scope: scopeLevel && scopeRegionId
            ? { level: scopeLevel, regionId: scopeRegionId }
            : null,
          summary: {
            totalSales,
            grossRevenue,
            returnCreditAmount,
            totalRevenue,
            grossProductQuantitySold: Number(rawSummary.grossProductQuantitySold || 0),
            totalQuantityReturned,
            totalQuantitySold,
            totalComponentQuantitySold,
            averageOrderValue: totalSales > 0 ? Math.round((totalRevenue / totalSales) * 100) / 100 : 0,
            totalProductsSold: Number(rawSummary.totalProductsSold || 0),
            totalVariantsSold: Number(rawSummary.totalVariantsSold || 0),
            totalRegionsCovered: Number(rawSummary.totalRegionsCovered || 0),
            totalPlatformsUsed: topPlatforms.length,
            mappedSales,
            unmappedSales: Math.max(totalSales - mappedSales, 0),
            mappingCoverage: totalSales > 0 ? Math.round((mappedSales / totalSales) * 10000) / 100 : 0,
          },
          salesWorkflow,
          topProducts: productRows.map((row: any) => ({
            ...row,
            grossQuantitySold: Number(row.grossQuantitySold || 0),
            quantityReturned: Number(row.quantityReturned || 0),
            quantitySold: Number(row.quantitySold || 0),
            orderCount: Number(row.orderCount || 0),
            grossRevenue: Number(row.grossRevenue || 0),
            returnCreditAmount: Number(row.returnCreditAmount || 0),
            revenue: Number(row.revenue || 0),
          })),
          topComponents: componentRows.map((row: any) => ({
            ...row,
            componentName: String(row.componentName || 'Komponen tanpa nama'),
            quantitySold: Number(row.quantitySold || 0),
            orderCount: Number(row.orderCount || 0),
            revenue: Number(row.revenue || 0),
          })),
          leastSoldProducts: leastSoldProductRows.map((row: any) => ({
            ...row,
            stockOnHand: Number(row.stockOnHand || 0),
            minStock: Number(row.minStock || 0),
            grossQuantitySold: Number(row.grossQuantitySold || 0),
            quantityReturned: Number(row.quantityReturned || 0),
            quantitySold: Number(row.quantitySold || 0),
            orderCount: Number(row.orderCount || 0),
            grossRevenue: Number(row.grossRevenue || 0),
            returnCreditAmount: Number(row.returnCreditAmount || 0),
            revenue: Number(row.revenue || 0),
            lastSoldAt: row.lastSoldAt || null,
          })),
          topVariants: variantRows.map((row: any) => ({
            ...row,
            variantName: String(row.variantName || '-'),
            grossQuantitySold: Number(row.grossQuantitySold || 0),
            quantityReturned: Number(row.quantityReturned || 0),
            quantitySold: Number(row.quantitySold || 0),
            orderCount: Number(row.orderCount || 0),
            grossRevenue: Number(row.grossRevenue || 0),
            returnCreditAmount: Number(row.returnCreditAmount || 0),
            revenue: Number(row.revenue || 0),
          })),
          topRegions: topRegions.map((row) => ({
            ...row,
            grossQuantity: Number(row.grossQuantity || 0),
            quantityReturned: Number(row.quantityReturned || 0),
            quantityPurchased: Number(row.quantityPurchased || 0),
          })),
          topPlatforms,
        },
        'Sales analytics retrieved successfully'
      );
    } catch (error) {
      next(error);
    }
  },

  async getUnmappedSales(req: Request, res: Response, next: NextFunction) {
    try {
      const { startDate, endDate } = getDefaultDateRange(req);
      const regionLevel = parseRegionLevel(req.query.regionLevel) || 'province';
      const { level: scopeLevel, regionId: scopeRegionId } = getScope(req);
      const region = regionConfig[regionLevel];
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 100);
      const scopeWhere = scopeLevel && scopeRegionId
        ? `AND s.${regionConfig[scopeLevel].saleColumn} = :scopeRegionId`
        : '';
      const replacements = { startDate, endDate, scopeRegionId, limit };

      const [countRows, sales] = await Promise.all([
        sequelize.query(
          `
            SELECT COUNT(*) AS total
            FROM sales s
            LEFT JOIN ${region.table} mapped
              ON mapped.id = s.${region.saleColumn}
              AND mapped.isActive = 1
            WHERE s.isInitialBalance = 0
              AND s.status NOT IN ('CANCELLED', 'REJECTED')
              AND DATE(s.saleDate) BETWEEN :startDate AND :endDate
              AND mapped.id IS NULL
              ${scopeWhere}
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
        sequelize.query(
          `
            SELECT
              s.id,
              s.saleNumber,
              s.saleDate,
              s.customerName,
              s.shippingAddress,
              s.shippingPostalCode
            FROM sales s
            LEFT JOIN ${region.table} mapped
              ON mapped.id = s.${region.saleColumn}
              AND mapped.isActive = 1
            WHERE s.isInitialBalance = 0
              AND s.status NOT IN ('CANCELLED', 'REJECTED')
              AND DATE(s.saleDate) BETWEEN :startDate AND :endDate
              AND mapped.id IS NULL
              ${scopeWhere}
            ORDER BY s.saleDate DESC, s.saleNumber ASC
            LIMIT :limit
          `,
          { replacements, type: QueryTypes.SELECT }
        ),
      ]);

      const saleRows = sales as Array<{
        id: string;
        saleNumber: string;
        saleDate: Date;
        customerName: string | null;
        shippingAddress: string | null;
        shippingPostalCode: string | null;
      }>;
      const postalCodes = Array.from(new Set(
        saleRows
          .map((sale) => extractPostalCode(sale.shippingPostalCode) || extractPostalCode(sale.shippingAddress))
          .filter((postalCode): postalCode is string => Boolean(postalCode))
      ));

      const postalCandidates = postalCodes.length > 0
        ? await sequelize.query(
          `
            SELECT
              v.kodepos AS postalCode,
              v.label AS village,
              d.label AS district,
              k.label AS regency,
              p.label AS province
            FROM kelurahan v
            INNER JOIN kecamatan d ON d.id = v.kecamatan_id
            INNER JOIN kabupaten k ON k.id = v.kabupaten_id
            INNER JOIN provinsi p ON p.id = v.provinsi_id
            WHERE v.kodepos IN (:postalCodes)
              AND v.isActive = 1
              AND d.isActive = 1
              AND k.isActive = 1
              AND p.isActive = 1
          `,
          { replacements: { postalCodes }, type: QueryTypes.SELECT }
        ) as Array<{
          postalCode: string;
          village: string;
          district: string;
          regency: string;
          province: string;
        }>
        : [];

      const candidatesByPostalCode = new Map<string, typeof postalCandidates>();
      for (const candidate of postalCandidates) {
        candidatesByPostalCode.set(candidate.postalCode, [
          ...(candidatesByPostalCode.get(candidate.postalCode) || []),
          candidate,
        ]);
      }

      const getCandidateLabel = (candidate: typeof postalCandidates[number]) => {
        const village = formatRegionLabel(candidate.village);
        const district = formatRegionLabel(candidate.district);
        const regency = formatRegionLabel(candidate.regency);
        const province = formatRegionLabel(candidate.province);

        if (regionLevel === 'province') return province;
        if (regionLevel === 'regency') return `${regency}, ${province}`;
        if (regionLevel === 'district') {
          return `${district}, ${regency}, ${province}`;
        }
        return `${village}, ${district}, ${regency}, ${province}`;
      };

      const items = saleRows.map((sale) => {
        const postalCode = extractPostalCode(sale.shippingPostalCode)
          || extractPostalCode(sale.shippingAddress);
        const postalMatches = postalCode ? candidatesByPostalCode.get(postalCode) || [] : [];
        const candidates = Array.from(new Set(postalMatches.map(getCandidateLabel))).slice(0, 5);

        let reason = 'Nama wilayah tidak dikenali; periksa kemungkinan typo atau format alamat.';
        if (!sale.shippingAddress?.trim()) {
          reason = 'Alamat pengiriman kosong.';
        } else if (!postalCode) {
          reason = 'Kode pos 5 digit tidak ditemukan; periksa format alamat atau kemungkinan typo.';
        } else if (postalMatches.length === 0) {
          reason = 'Kode pos tidak tersedia di master wilayah atau kemungkinan salah ketik.';
        } else if (candidates.length > 1) {
          reason = `Kode pos digunakan oleh beberapa ${regionLabels[regionLevel]}; perlu verifikasi alamat.`;
        } else {
          reason = 'Kode pos dikenali dan data dapat dicoba dipetakan ulang.';
        }

        return {
          ...sale,
          postalCode,
          reason,
          candidates,
        };
      });

      successResponse(
        res,
        {
          regionLevel,
          total: Number((countRows[0] as any)?.total || 0),
          shown: items.length,
          items,
        },
        'Unmapped sales diagnostics retrieved successfully'
      );
    } catch (error) {
      next(error);
    }
  },
};

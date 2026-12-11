jest.mock('../src/models', () => {
  const values = (names: string[]) => Object.fromEntries(names.map(name => [name, name]));
  const model = () => ({ findByPk: jest.fn(), findOne: jest.fn(), findAll: jest.fn(), findAndCountAll: jest.fn(), count: jest.fn(), create: jest.fn() });
  return {
    Complaint: model(), ComplaintComponentShipment: model(), Expense: model(),
    Product: model(), ProductVariant: model(), Sale: model(), SaleItem: model(),
    SaleReturn: model(), SaleReturnItem: model(), Settlement: model(), StockMovement: model(),
    ComplaintStatus: values(['PENDING_TCP_REVIEW', 'REJECTED_BY_TCP', 'ACCEPTED_BY_TCP', 'REPLACEMENT_SHIPPED', 'WAITING_USER_CONFIRMATION', 'WAITING_USER_DELIVERY_CONFIRMATION', 'MONITORING_CUSTOMER_CONFIRMATION', 'FOLLOW_UP_REQUIRED', 'COMPLETED', 'CONVERTED_TO_RETURN']),
    ComplaintType: values(['HARDWARE', 'ACCESSORY']),
    ComplaintResolutionType: values(['SETTLEMENT_DEDUCTION', 'SEND_COMPONENT', 'CONVERT_TO_RETURN', 'NO_ACTION']),
    ComplaintResolutionStatus: values(['PENDING_DECISION', 'IN_PROGRESS', 'WAITING_USER_CONFIRMATION', 'COMPLETED']),
    SaleStatus: values(['PROCESSED', 'COMPLETED', 'SETTLED']),
    SaleReturnStatus: values(['PENDING_REVIEW', 'WAITING_ITEM_RETURN', 'ITEM_RECEIVED']),
    ReturnSourceType: { COMPLAINT: 'COMPLAINT' }, MovementType: { OUT: 'OUT' }, AuditAction: { UPDATE: 'UPDATE' },
  };
});
jest.mock('../src/config/database', () => ({ sequelize: { transaction: jest.fn(), literal: jest.fn(value => value) } }));
jest.mock('../src/services/socket.service', () => ({ socketService: {
  emitToUser: jest.fn(), emitToTCP: jest.fn(), broadcastDataRefresh: jest.fn(),
} }));
jest.mock('../src/services/audit.service', () => ({ auditService: { log: jest.fn() } }));
jest.mock('../src/middlewares/uploadComplaint', () => ({
  complaintReceiptDir: '.', uploadComplaintSubmission: (_req: any, _res: any, next: any) => next(),
}));
jest.mock('../src/middlewares/auth', () => ({ auth: (_req: any, _res: any, next: any) => next() }));

import { complaintController } from '../src/controllers/complaint.controller';
import routes from '../src/routes/complaint.routes';
import { Complaint, Product, ProductVariant, StockMovement, Expense, Settlement, SaleReturn, SaleReturnItem, ComplaintComponentShipment } from '../src/models';
import { sequelize } from '../src/config/database';
import { auditService } from '../src/services/audit.service';

describe('user-driven complaint workflow', () => {
  let complaint: any, transaction: any, req: any, res: any, next: jest.Mock, product: any, variant: any;
  const controller = complaintController as any;
  beforeEach(() => {
    jest.resetAllMocks();
    transaction = { LOCK: { UPDATE: 'UPDATE' }, commit: jest.fn(), rollback: jest.fn() };
    (sequelize.transaction as jest.Mock).mockResolvedValue(transaction);
    complaint = {
      id: 'complaint', createdBy: 'owner', status: 'PENDING_TCP_REVIEW', saleId: 'sale',
      complaintNumber: 'CMP-TEST', complaintReceiptPdf: '/uploads/complaints/receipts/test.pdf',
      complaintPhoto: '/photo.webp', reason: 'Barang bermasalah',
      sale: { items: [{ id: 'item', productId: 'product', quantity: 2 }] },
    };
    complaint.update = jest.fn(async patch => Object.assign(complaint, patch));
    complaint.toJSON = () => ({ ...complaint });
    (Complaint.findByPk as jest.Mock).mockResolvedValue(complaint);
    product = { id: 'product', name: 'Komponen', stock: 10 };
    product.update = jest.fn(async patch => Object.assign(product, patch));
    variant = { id: 'variant', stock: 10 };
    variant.update = jest.fn(async patch => Object.assign(variant, patch));
    (Product.findByPk as jest.Mock).mockResolvedValue(product);
    (ProductVariant.findOne as jest.Mock).mockResolvedValue(variant);
    (StockMovement.create as jest.Mock).mockResolvedValue({ id: 'movement' });
    (Settlement.create as jest.Mock).mockResolvedValue({ id: 'settlement' });
    (SaleReturn.create as jest.Mock).mockResolvedValue({ id: 'return' });
    req = { user: { id: 'owner', roleName: 'USER' }, params: { id: 'complaint' },
      body: {}, ip: '127.0.0.1', headers: {} };
    res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    next = jest.fn();
  });

  test('ADMIN_ORDER can list and inspect all complaints while USER remains owner-scoped', async () => {
    const complaintCount = Complaint.count as unknown as jest.Mock;
    const complaintFindAndCount = Complaint.findAndCountAll as unknown as jest.Mock;
    (Complaint.findAndCountAll as jest.Mock).mockResolvedValue({ count: 1, rows: [complaint] });
    (Complaint.count as jest.Mock).mockResolvedValue(1);

    req.user = { id: 'order-admin', roleName: 'ADMIN_ORDER' };
    req.query = { page: 1, limit: 10 };
    await controller.getSummary(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(complaintCount.mock.calls[0][0].where).not.toHaveProperty('createdBy');

    await controller.getAll(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(complaintFindAndCount.mock.calls[complaintFindAndCount.mock.calls.length - 1][0].where).not.toHaveProperty('createdBy');

    await controller.getById(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalled();

    jest.clearAllMocks();
    req.user = { id: 'stranger', roleName: 'USER' };
    req.query = { page: 1, limit: 10 };
    (Complaint.findAndCountAll as jest.Mock).mockResolvedValue({ count: 0, rows: [] });
    await controller.getAll(req, res, next);
    expect(complaintFindAndCount.mock.calls[complaintFindAndCount.mock.calls.length - 1][0].where.createdBy).toBe('stranger');

    await controller.getById(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  const mutationCases = [
    ['setDecision', { resolutionType: 'NO_ACTION' }],
    ['recordSettlementDeduction', { deductionAmount: 10, netReceivedAmount: 90, deductionReason: 'Potongan barang' }],
    ['processComponentShipment', { items: [{ productId: 'product', variantName: 'HITAM', quantity: 2 }], shippingCost: 5 }],
    ['convertToReturn', { items: [{ saleItemId: 'item', qtyRequested: 1 }] }],
    ['markHandled', {}],
  ] as const;

  test.each(mutationCases)('%s blocks another user before writes', async (method, body) => {
    req.user.id = 'stranger'; req.body = body; complaint.status = 'ACCEPTED_BY_TCP';
    await controller[method](req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(complaint.update).not.toHaveBeenCalled();
    expect(StockMovement.create).not.toHaveBeenCalled();
    expect(Settlement.create).not.toHaveBeenCalled();
    expect(SaleReturn.create).not.toHaveBeenCalled();
  });

  test.each(mutationCases)('%s rejects passive TCP at handler level', async (method, body) => {
    req.user.roleName = 'TCP'; req.body = body; complaint.status = 'ACCEPTED_BY_TCP';
    await controller[method](req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(complaint.update).not.toHaveBeenCalled();
  });

  test.each(mutationCases.slice(0, 4))('%s rejects a closed case before writes', async (method, body) => {
    complaint.status = 'COMPLETED'; req.body = body;
    await controller[method](req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(complaint.update).not.toHaveBeenCalled();
    expect(product.update).not.toHaveBeenCalled();
  });

  test.each(['USER', 'ADMIN_ORDER', 'ADMIN', 'SUPER_ADMIN', 'DEV'])('%s can resolve an authorized case', async role => {
    req.user.roleName = role;
    if (['ADMIN', 'SUPER_ADMIN', 'DEV'].includes(role)) req.user.id = 'administrator';
    req.body = { resolutionType: 'NO_ACTION' };
    await controller.setDecision(req, res, next);
    expect(next).not.toHaveBeenCalled(); expect(complaint.status).toBe('COMPLETED');
  });

  test('owner ships once; retry does not duplicate stock, variant, or expense', async () => {
    complaint.status = 'ACCEPTED_BY_TCP';
    req.body = { items: [{ productId: 'product', variantName: 'HITAM', quantity: 2 }], shippingCost: 5 };
    await controller.processComponentShipment(req, res, next);
    expect(next).not.toHaveBeenCalled(); expect(product.stock).toBe(8); expect(variant.stock).toBe(8);
    expect(complaint.status).toBe('WAITING_USER_DELIVERY_CONFIRMATION');
    await controller.processComponentShipment(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(StockMovement.create).toHaveBeenCalledTimes(1); expect(Expense.create).toHaveBeenCalledTimes(1);
    expect(ComplaintComponentShipment.create).toHaveBeenCalledTimes(1);
    expect(Complaint.findByPk).toHaveBeenCalledWith('complaint', expect.objectContaining({ lock: 'UPDATE' }));
    expect(Product.findByPk).toHaveBeenCalledWith('product', expect.objectContaining({ lock: 'UPDATE' }));
  });

  test('owner records deduction; retry does not create another settlement', async () => {
    req.body = { deductionAmount: 10, netReceivedAmount: 90, deductionReason: 'Potongan barang' };
    await controller.recordSettlementDeduction(req, res, next);
    expect(next).not.toHaveBeenCalled(); expect(complaint.status).toBe('COMPLETED');
    await controller.recordSettlementDeduction(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(Settlement.create).toHaveBeenCalledTimes(1);
  });

  test('owner converts to return once', async () => {
    req.body = { items: [{ saleItemId: 'item', qtyRequested: 1 }] };
    await controller.convertToReturn(req, res, next);
    expect(next).not.toHaveBeenCalled(); expect(complaint.status).toBe('CONVERTED_TO_RETURN');
    await controller.convertToReturn(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(SaleReturn.create).toHaveBeenCalledTimes(1); expect(SaleReturnItem.create).toHaveBeenCalledTimes(1);
  });

  test.each(['PENDING_TCP_REVIEW', 'FOLLOW_UP_REQUIRED'])('print starts %s once, never touches inventory', async status => {
    complaint.status = status; req.user.roleName = 'TCP';
    await controller.print(req, res, next);
    expect(next).not.toHaveBeenCalled(); expect(complaint.status).toBe('ACCEPTED_BY_TCP');
    await controller.print(req, res, next);
    expect(complaint.update).toHaveBeenCalledTimes(1); expect(auditService.log).toHaveBeenCalledTimes(1);
    expect(StockMovement.create).not.toHaveBeenCalled(); expect(Expense.create).not.toHaveBeenCalled();
  });

  test.each(['WAITING_USER_DELIVERY_CONFIRMATION', 'MONITORING_CUSTOMER_CONFIRMATION', 'COMPLETED', 'CONVERTED_TO_RETURN'])('reprint preserves %s', async status => {
    complaint.status = status; req.user.roleName = 'TCP';
    await controller.print(req, res, next);
    expect(next).not.toHaveBeenCalled(); expect(complaint.status).toBe(status);
    expect(complaint.update).not.toHaveBeenCalled();
  });

  test('missing receipt fails print without starting handling', async () => {
    complaint.complaintReceiptPdf = null; req.user.roleName = 'TCP';
    await controller.print(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(complaint.update).not.toHaveBeenCalled();
  });

  test('legacy claim remains an idempotent print alias', async () => {
    req.user.roleName = 'TCP';
    await controller.claim(req, res, next); await controller.claim(req, res, next);
    expect(next).not.toHaveBeenCalled(); expect(complaint.update).toHaveBeenCalledTimes(1);
  });

  test('actual route RBAC grants user decisions but restricts TCP to print', () => {
    const stack = (routes as any).stack;
    const decisions = ['/decision', '/settlement-deduction', '/component-shipment', '/convert-to-return', '/mark-handled'];
    for (const suffix of decisions) {
      const layer = stack.find((item: any) => item.route?.path === `/:id${suffix}`);
      expect(layer).toBeDefined();
      for (const role of ['USER', 'ADMIN_ORDER', 'ADMIN', 'SUPER_ADMIN', 'DEV']) {
        const done = jest.fn(); layer.route.stack[0].handle({ user: { roleName: role } }, res, done);
        expect(done).toHaveBeenCalledWith();
      }
      const denied = jest.fn(); layer.route.stack[0].handle({ user: { roleName: 'TCP' } }, res, denied);
      expect(denied).toHaveBeenCalledWith(expect.any(Error));
    }
    const print = stack.find((item: any) => item.route?.path === '/:id/print');
    expect(print).toBeDefined();
    const allowed = jest.fn(); print.route.stack[0].handle({ user: { roleName: 'TCP' } }, res, allowed);
    expect(allowed).toHaveBeenCalledWith();
  });
});

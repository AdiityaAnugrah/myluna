jest.mock('../src/config/database', () => ({ sequelize: { transaction: jest.fn(), literal: jest.fn(value => value) } }));
jest.mock('../src/models', () => ({
  Category: {},
  DisplayMovementType: { IN: 'IN', OUT: 'OUT', ADJUSTMENT: 'ADJUSTMENT' },
  DisplayProduct: { count: jest.fn(), findAll: jest.fn() },
  DisplayRequestStatus: { PENDING: 'PENDING', APPROVED: 'APPROVED', REJECTED: 'REJECTED' },
  DisplayRequestType: { STOCK_IN: 'STOCK_IN', STOCK_OUT: 'STOCK_OUT', ADJUSTMENT: 'ADJUSTMENT' },
  DisplayReturn: { count: jest.fn(), findAll: jest.fn(), findByPk: jest.fn() },
  DisplayReturnItem: {},
  DisplayReturnStatus: { READY_TO_SEND: 'READY_TO_SEND', SENT: 'SENT', RECEIVED: 'RECEIVED', COMPLETED: 'COMPLETED', CANCELLED: 'CANCELLED' },
  DisplayStockMovement: { findAll: jest.fn() },
  DisplayStockRequest: { count: jest.fn(), findAll: jest.fn() },
  Product: { count: jest.fn(), findAll: jest.fn() },
  ProductVariant: {},
  User: {},
}));
jest.mock('../src/services/audit.service', () => ({ auditService: { log: jest.fn() } }));
jest.mock('../src/services/socket.service', () => ({ socketService: { emitToAdmins: jest.fn(), broadcastDataRefresh: jest.fn() } }));

import { displayController } from '../src/controllers/display.controller';
import { DisplayProduct, DisplayReturn, DisplayStockRequest, Product } from '../src/models';

const requestFindAll = DisplayStockRequest.findAll as jest.Mock;
const requestCount = DisplayStockRequest.count as jest.Mock;
const returnFindAll = DisplayReturn.findAll as jest.Mock;
const returnCount = DisplayReturn.count as jest.Mock;

function response() {
  return { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
}

describe('Display read access for ADMIN_ORDER', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requestFindAll.mockResolvedValue([]);
    requestCount.mockResolvedValue(0);
    returnFindAll.mockResolvedValue([]);
    returnCount.mockResolvedValue(0);
    (Product.count as jest.Mock).mockResolvedValue(0);
    (Product.findAll as jest.Mock).mockResolvedValue([]);
    (DisplayProduct.count as jest.Mock).mockResolvedValue(0);
  });

  it('lists requests and returns from all users for ADMIN_ORDER', async () => {
    const res = response();
    const next = jest.fn();
    const req = { user: { id: 'order-admin', roleName: 'ADMIN_ORDER' }, query: {} } as any;

    await displayController.getRequests(req, res as any, next);
    await displayController.getReturns(req, res as any, next);

    expect(next).not.toHaveBeenCalled();
    expect(requestFindAll.mock.calls[0][0].where).toEqual({});
    expect(returnFindAll.mock.calls[0][0].where).toEqual({});
  });

  it('summarizes pending requests and returns across users for ADMIN_ORDER', async () => {
    const res = response();
    const next = jest.fn();
    const req = { user: { id: 'order-admin', roleName: 'ADMIN_ORDER' } } as any;

    await displayController.summary(req, res as any, next);

    expect(next).not.toHaveBeenCalled();
    expect(requestCount.mock.calls[0][0].where).toEqual({ status: 'PENDING' });
    expect(returnCount.mock.calls[0][0].where).toEqual({});
  });

  it('keeps USER request and return lists scoped to their own records', async () => {
    const res = response();
    const next = jest.fn();
    const req = { user: { id: 'user-1', roleName: 'USER' }, query: {} } as any;

    await displayController.getRequests(req, res as any, next);
    await displayController.getReturns(req, res as any, next);

    expect(requestFindAll.mock.calls[0][0].where).toEqual({ requestedBy: 'user-1' });
    expect(returnFindAll.mock.calls[0][0].where).toEqual({ createdBy: 'user-1' });
  });
});

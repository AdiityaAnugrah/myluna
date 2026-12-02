const mockTransaction = {
  LOCK: { UPDATE: 'UPDATE' },
  commit: jest.fn(),
  rollback: jest.fn(),
};

jest.mock('../src/config/database', () => ({
  sequelize: { transaction: jest.fn(async () => mockTransaction) },
}));

jest.mock('../src/models', () => ({
  Category: {},
  DisplayMovementType: { IN: 'IN', OUT: 'OUT', ADJUSTMENT: 'ADJUSTMENT' },
  DisplayProduct: { findByPk: jest.fn() },
  DisplayRequestStatus: { PENDING: 'PENDING', APPROVED: 'APPROVED', REJECTED: 'REJECTED' },
  DisplayRequestType: { STOCK_IN: 'STOCK_IN', STOCK_OUT: 'STOCK_OUT', ADJUSTMENT: 'ADJUSTMENT' },
  DisplayReturn: {},
  DisplayReturnItem: {},
  DisplayReturnStatus: { READY_TO_SEND: 'READY_TO_SEND', SENT: 'SENT', RECEIVED: 'RECEIVED', COMPLETED: 'COMPLETED', CANCELLED: 'CANCELLED' },
  DisplayStockMovement: { findAll: jest.fn(), create: jest.fn() },
  DisplayStockRequest: { findByPk: jest.fn() },
  Product: {},
  ProductVariant: {},
  User: {},
}));

jest.mock('../src/services/audit.service', () => ({
  auditService: { log: jest.fn() },
}));

jest.mock('../src/services/socket.service', () => ({
  socketService: { emitToAdmins: jest.fn() },
}));

import { displayController } from '../src/controllers/display.controller';
import { DisplayProduct, DisplayStockMovement, DisplayStockRequest } from '../src/models';
import { auditService } from '../src/services/audit.service';
import { socketService } from '../src/services/socket.service';

const mockFindByPk = DisplayStockRequest.findByPk as jest.Mock;
const mockFindSlotByPk = DisplayProduct.findByPk as jest.Mock;
const mockFindMovements = DisplayStockMovement.findAll as jest.Mock;
const mockCreateMovement = DisplayStockMovement.create as jest.Mock;
const mockAuditLog = auditService.log as jest.Mock;
const mockEmitToAdmins = socketService.emitToAdmins as jest.Mock;

function makeRequest(roleName: string) {
  return {
    params: { id: 'request-1' },
    user: { id: 'dev-1', roleName },
    ip: '127.0.0.1',
    get: jest.fn(() => 'test-agent'),
  } as any;
}

function makeResponse() {
  const response: any = {};
  response.status = jest.fn(() => response);
  response.json = jest.fn(() => response);
  return response;
}

describe('Display request deletion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTransaction.commit.mockReset();
    mockTransaction.rollback.mockReset();
  });

  it.each(['PENDING', 'REJECTED'])('lets DEV delete a %s request and audits the snapshot', async (status) => {
    const before = { id: 'request-1', status, productId: 'slot-1' };
    const destroy = jest.fn();
    mockFindByPk.mockResolvedValue({ ...before, toJSON: () => before, destroy });
    const response = makeResponse();
    const next = jest.fn();

    await displayController.deleteRequest(makeRequest('DEV'), response, next);

    expect(mockAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'DELETE', entity: 'DisplayStockRequest', entityId: 'request-1', before: expect.objectContaining(before), after: null,
    }), mockTransaction);
    expect(destroy).toHaveBeenCalledWith({ transaction: mockTransaction });
    expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
    expect(mockTransaction.rollback).not.toHaveBeenCalled();
    expect(mockEmitToAdmins).toHaveBeenCalledWith('data:refresh', expect.objectContaining({ action: 'DELETE' }));
    expect(response.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });

  it('deletes an approved request with a compensating stock movement and audit snapshot', async () => {
    const before = { id: 'request-1', status: 'APPROVED', productId: 'slot-1' };
    const destroy = jest.fn();
    const update = jest.fn();
    mockFindByPk.mockResolvedValue({ ...before, toJSON: () => before, destroy });
    mockFindMovements.mockResolvedValue([{ productId: 'slot-1', stockBefore: 0, stockAfter: 1 }]);
    mockFindSlotByPk.mockResolvedValue({ id: 'slot-1', stock: 1, slotLimit: 1, update });
    const response = makeResponse();
    const next = jest.fn();

    await displayController.deleteRequest(makeRequest('DEV'), response, next);

    expect(mockCreateMovement).toHaveBeenCalledWith(expect.objectContaining({
      type: 'OUT', quantity: 1, stockAfter: 0, reference: 'DISPLAY_REQUEST_DELETE:request-1',
    }), { transaction: mockTransaction });
    expect(update).toHaveBeenCalledWith({ stock: 0, status: 'STORED' }, { transaction: mockTransaction });
    expect(mockAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      before: expect.objectContaining({ ...before, stockCorrection: expect.objectContaining({ stockBefore: 1, stockAfter: 0 }) }),
    }), mockTransaction);
    expect(destroy).toHaveBeenCalledWith({ transaction: mockTransaction });
    expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
    expect(mockTransaction.rollback).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });

  it('keeps an approved request when its stock impact cannot be reversed within slot bounds', async () => {
    const destroy = jest.fn();
    mockFindByPk.mockResolvedValue({ id: 'request-1', productId: 'slot-1', status: 'APPROVED', destroy });
    mockFindMovements.mockResolvedValue([{ productId: 'slot-1', stockBefore: 0, stockAfter: 1 }]);
    mockFindSlotByPk.mockResolvedValue({ id: 'slot-1', stock: 0, slotLimit: 1, update: jest.fn() });
    const next = jest.fn();

    await displayController.deleteRequest(makeRequest('DEV'), makeResponse(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(destroy).not.toHaveBeenCalled();
    expect(mockCreateMovement).not.toHaveBeenCalled();
    expect(mockAuditLog).not.toHaveBeenCalled();
    expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    expect(mockTransaction.commit).not.toHaveBeenCalled();
  });

  it('keeps an approved request when its original stock movement cannot be identified uniquely', async () => {
    const destroy = jest.fn();
    mockFindByPk.mockResolvedValue({ id: 'request-1', productId: 'slot-1', status: 'APPROVED', destroy });
    mockFindMovements.mockResolvedValue([]);
    const next = jest.fn();

    await displayController.deleteRequest(makeRequest('DEV'), makeResponse(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(destroy).not.toHaveBeenCalled();
    expect(mockAuditLog).not.toHaveBeenCalled();
    expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
  });

  it('rejects non-DEV callers before reading the request', async () => {
    const next = jest.fn();

    await displayController.deleteRequest(makeRequest('ADMIN'), makeResponse(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(mockFindByPk).not.toHaveBeenCalled();
    expect(mockAuditLog).not.toHaveBeenCalled();
    expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
  });
});

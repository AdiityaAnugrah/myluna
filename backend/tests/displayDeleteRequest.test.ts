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
  DisplayProduct: {},
  DisplayRequestStatus: { PENDING: 'PENDING', APPROVED: 'APPROVED', REJECTED: 'REJECTED' },
  DisplayRequestType: { STOCK_IN: 'STOCK_IN', STOCK_OUT: 'STOCK_OUT', ADJUSTMENT: 'ADJUSTMENT' },
  DisplayReturn: {},
  DisplayReturnItem: {},
  DisplayReturnStatus: { READY_TO_SEND: 'READY_TO_SEND', SENT: 'SENT', RECEIVED: 'RECEIVED', COMPLETED: 'COMPLETED', CANCELLED: 'CANCELLED' },
  DisplayStockMovement: {},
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
import { DisplayStockRequest } from '../src/models';
import { auditService } from '../src/services/audit.service';
import { socketService } from '../src/services/socket.service';

const mockFindByPk = DisplayStockRequest.findByPk as jest.Mock;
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
      action: 'DELETE', entity: 'DisplayStockRequest', entityId: 'request-1', before, after: null,
    }), mockTransaction);
    expect(destroy).toHaveBeenCalledWith({ transaction: mockTransaction });
    expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
    expect(mockTransaction.rollback).not.toHaveBeenCalled();
    expect(mockEmitToAdmins).toHaveBeenCalledWith('data:refresh', expect.objectContaining({ action: 'DELETE' }));
    expect(response.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });

  it('does not delete an approved request or create an audit entry', async () => {
    const destroy = jest.fn();
    mockFindByPk.mockResolvedValue({ status: 'APPROVED', destroy });
    const next = jest.fn();

    await displayController.deleteRequest(makeRequest('DEV'), makeResponse(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(destroy).not.toHaveBeenCalled();
    expect(mockAuditLog).not.toHaveBeenCalled();
    expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    expect(mockTransaction.commit).not.toHaveBeenCalled();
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

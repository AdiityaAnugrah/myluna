jest.mock('../src/config/database', () => ({ sequelize: {} }));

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
  DisplayStockRequest: { findAll: jest.fn() },
  Product: { findAll: jest.fn() },
  ProductVariant: {},
  User: {},
}));

import { displayController } from '../src/controllers/display.controller';
import { DisplayStockRequest, Product } from '../src/models';
import { Op } from 'sequelize';

const mockFindProducts = Product.findAll as jest.Mock;
const mockFindPendingRequests = DisplayStockRequest.findAll as jest.Mock;

function makeResponse() {
  const response: any = {};
  response.status = jest.fn(() => response);
  response.json = jest.fn(() => response);
  return response;
}

describe('Display product request eligibility', () => {
  beforeEach(() => jest.clearAllMocks());

  it('marks products with any pending request so users cannot select a blocked product in a multi-request form', async () => {
    mockFindProducts.mockResolvedValue([
      { id: 'source-a', name: 'Product A', sku: 'A', stock: 1, isActive: true, sellingPrice: 10, displaySlot: { id: 'slot-a', stock: 0, slotLimit: 1 } },
      { id: 'source-b', name: 'Product B', sku: 'B', stock: 1, isActive: true, sellingPrice: 10, displaySlot: { id: 'slot-b', stock: 0, slotLimit: 1 } },
      { id: 'source-c', name: 'Product C', sku: 'C', stock: 1, isActive: true, sellingPrice: 10, displaySlot: null },
    ]);
    mockFindPendingRequests.mockResolvedValue([{ productId: 'slot-b' }]);
    const response = makeResponse();

    await displayController.getProducts({ query: { page: '1', limit: '20' } } as any, response, jest.fn());

    const data = response.json.mock.calls[0][0].data.products;
    expect(data.map((product: any) => [product.productId, product.hasPendingRequest])).toEqual([
      ['source-a', false],
      ['source-b', true],
      ['source-c', false],
    ]);
    expect(mockFindPendingRequests).toHaveBeenCalledWith(expect.objectContaining({
      where: { productId: { [Op.in]: ['slot-a', 'slot-b'] }, status: 'PENDING' },
      attributes: ['productId'],
      raw: true,
    }));
  });
});

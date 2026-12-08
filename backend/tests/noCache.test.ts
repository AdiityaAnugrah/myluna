import { noCache } from '../src/middlewares/noCache';

describe('noCache middleware', () => {
  it('prevents authenticated product data from being conditionally cached', () => {
    const res = { setHeader: jest.fn() } as any;
    const next = jest.fn();

    noCache({} as any, res, next);

    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.setHeader).toHaveBeenCalledWith('Pragma', 'no-cache');
    expect(res.setHeader).toHaveBeenCalledWith('Expires', '0');
    expect(next).toHaveBeenCalledTimes(1);
  });
});

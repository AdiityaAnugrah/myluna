import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';

// Execute the actual page handler with browser/API doubles. This is not a
// rendered browser test, but covers popup ordering and API failure semantics.
describe('complaint Print click handler', () => {
  const page = fs.readFileSync(path.resolve(__dirname, '../../frontend/app/(dashboard)/complaints/page.tsx'), 'utf8');
  const start = page.indexOf('  const handlePrintComplaint =');
  const end = page.indexOf('  const handleRequestFollowUp =', start);
  const handlerSource = page.slice(start, end);
  let tab: any, windowMock: any, printComplaint: any, notify: any, printInFlight: any, handler: any;
  beforeEach(() => {
    tab = { opener: {}, document: { body: { textContent: '' } }, location: { replace: jest.fn() }, close: jest.fn() };
    windowMock = { open: jest.fn(() => tab) };
    printComplaint = { mutateAsync: jest.fn().mockResolvedValue({ data: { complaintReceiptPdf: '/receipt.pdf' } }) };
    notify = { error: jest.fn(), warning: jest.fn() };
    printInFlight = { current: false };
    handler = vm.runInNewContext(ts.transpileModule(handlerSource + '\nhandlePrintComplaint;', {
      compilerOptions: { target: ts.ScriptTarget.ES2020 },
    }).outputText, { window: windowMock, printComplaint, notify, printInFlight, getImageUrl: (url: string) => url });
  });

  test('missing receipt does not open a tab or mutate status', async () => {
    await handler({ id: 'case' });
    expect(windowMock.open).not.toHaveBeenCalled(); expect(printComplaint.mutateAsync).not.toHaveBeenCalled();
  });
  test('blocked popup does not mutate status', async () => {
    windowMock.open.mockReturnValue(null);
    await handler({ id: 'case', complaintReceiptPdf: '/receipt.pdf' });
    expect(printComplaint.mutateAsync).not.toHaveBeenCalled(); expect(notify.warning).toHaveBeenCalled();
  });
  test('successful request opens receipt from server with no opener access', async () => {
    await handler({ id: 'case', complaintReceiptPdf: '/old-receipt.pdf' });
    expect(printComplaint.mutateAsync).toHaveBeenCalledWith({ id: 'case' });
    expect(tab.location.replace).toHaveBeenCalledWith('/receipt.pdf'); expect(tab.opener).toBeNull();
    expect(windowMock.open.mock.invocationCallOrder[0]).toBeLessThan(printComplaint.mutateAsync.mock.invocationCallOrder[0]);
    expect(printInFlight.current).toBe(false);
  });
  test('failed API closes placeholder without opening receipt', async () => {
    printComplaint.mutateAsync.mockRejectedValue(new Error('offline'));
    await handler({ id: 'case', complaintReceiptPdf: '/receipt.pdf' });
    expect(tab.close).toHaveBeenCalled(); expect(tab.location.replace).not.toHaveBeenCalled();
    expect(printInFlight.current).toBe(false);
  });
  test('double click only creates one request', async () => {
    let resolve!: (value: unknown) => void;
    printComplaint.mutateAsync.mockImplementation(() => new Promise(done => { resolve = done; }));
    const first = handler({ id: 'case', complaintReceiptPdf: '/receipt.pdf' });
    await handler({ id: 'case', complaintReceiptPdf: '/receipt.pdf' });
    expect(printComplaint.mutateAsync).toHaveBeenCalledTimes(1); expect(windowMock.open).toHaveBeenCalledTimes(1);
    resolve({ data: { complaintReceiptPdf: '/receipt.pdf' } }); await first;
  });
  test('page no longer exposes separate accept/rehandle commands', () => {
    expect(page).not.toContain('handleClaim'); expect(page).not.toContain('Tangani Lagi');
    expect(page).toContain("canManageComplaint && ['PENDING_TCP_REVIEW', 'ACCEPTED_BY_TCP', 'FOLLOW_UP_REQUIRED']");
    expect(page).toContain('{canTcpPrint && (');
  });
});

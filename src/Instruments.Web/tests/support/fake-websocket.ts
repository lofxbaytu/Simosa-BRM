// 測試用的假 WebSocket(happy-dom;第三十六輪起共用):以 vi.stubGlobal('WebSocket', FakeWebSocket) 換掉瀏覽器的 WebSocket,
// open() 模擬連線成功,push(frame) 依序餵核心送來的框(狀態幀、事件框、ack 框),sent 記下教官站送出的指令。

export class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
  /** 模擬連線成功 */
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  /** 核心送來一框 */
  push(frame: unknown): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  /** 送出的指令中 type 為 kind 的筆數 */
  sentCount(kind: string): number {
    return this.sent.filter((s) => (JSON.parse(s) as { type?: string }).type === kind).length;
  }
}

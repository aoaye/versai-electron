import '@testing-library/jest-dom'

class ResizeObserverStub {
  observe(): void {
    /* jsdom has no layout engine */
  }
  unobserve(): void {
    /* jsdom has no layout engine */
  }
  disconnect(): void {
    /* jsdom has no layout engine */
  }
}

Object.defineProperty(globalThis, 'ResizeObserver', {
  writable: true,
  configurable: true,
  value: ResizeObserverStub
})

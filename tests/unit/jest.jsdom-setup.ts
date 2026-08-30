import '@testing-library/jest-dom'
import { TextDecoder, TextEncoder } from 'util'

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

Object.defineProperty(globalThis, 'TextEncoder', {
  writable: true,
  configurable: true,
  value: TextEncoder
})

Object.defineProperty(globalThis, 'TextDecoder', {
  writable: true,
  configurable: true,
  value: TextDecoder
})

import { expect, type Locator } from '@playwright/test'

export async function expectEditorLayout(root: Locator): Promise<void> {
  await expect(root).toBeInViewport({ ratio: 0.98 })
  await expect
    .poll(() =>
      root.evaluate((frame) => {
        const issues: string[] = []
        const scrollOwners = new Set<Element>()
        for (const node of [frame, ...frame.querySelectorAll('*')]) {
          if (!node.clientWidth || !node.clientHeight || !(node instanceof HTMLElement)) continue
          const style = getComputedStyle(node)
          const name = node.dataset.testid || node.className || node.tagName
          if (node.matches('textarea,input,select')) continue
          if (node.scrollHeight > node.clientHeight + 2 && /auto|scroll/.test(style.overflowY)) {
            for (
              let parent = node.parentElement;
              parent && frame.contains(parent);
              parent = parent.parentElement
            ) {
              if (scrollOwners.has(parent)) issues.push('nested scroll ' + name)
            }
            scrollOwners.add(node)
          }
          if (
            node.scrollWidth > node.clientWidth + 2 &&
            (/auto|scroll/.test(style.overflowX) ||
              node.matches('button,.editor-tools,.editor-frame'))
          )
            issues.push('horizontal overflow ' + name)
        }
        return issues
      })
    )
    .toEqual([])
}

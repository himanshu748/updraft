export function flightKey(
  code: string,
  repeat: boolean,
  target: Pick<HTMLElement, 'tagName' | 'isContentEditable'> | null,
): boolean {
  if (
    repeat ||
    target?.tagName === 'INPUT' ||
    target?.tagName === 'TEXTAREA' ||
    target?.isContentEditable
  )
    return false
  return (
    code === 'ArrowUp' || (code === 'Space' && target?.tagName !== 'BUTTON')
  )
}

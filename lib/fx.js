// 버튼을 누를 때 꽃잎이 튀는 효과
export function burst(container, x, y) {
  if (!container) return;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 2; i++) {
    const s = document.createElement('span');
    s.className = 'pt';
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    s.style.setProperty('--dx', Math.random() * 120 - 60 + 'px');
    container.appendChild(s);
    setTimeout(() => s.remove(), 760);
  }
}

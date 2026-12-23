/** 운영체제의 테마 설정을 따라 화면 색상을 바꾼다. */
export function setupTheme(): void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const update = () => document.documentElement.classList.toggle('dark', media.matches);
  update();
  media.addEventListener('change', update);
}

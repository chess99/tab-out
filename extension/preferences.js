// 兼容上游 config.local.js 的两个词法常量。只执行安装包中确实存在的本地文件。
export async function loadRules() {
  if (!chrome.runtime.getPackageDirectoryEntry) return {};
  const root = await new Promise(resolve => chrome.runtime.getPackageDirectoryEntry(resolve));
  if (!root) return {};
  const found = await new Promise(resolve =>
    root.getFile('config.local.js', {}, () => resolve(true), () => resolve(false)));
  if (!found) return {};
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.onload = resolve;
    script.onerror = reject;
    script.src = chrome.runtime.getURL('config.local.js');
    document.head.append(script);
  });
  return {
    home: typeof LOCAL_LANDING_PAGE_PATTERNS !== 'undefined' && Array.isArray(LOCAL_LANDING_PAGE_PATTERNS)
      ? LOCAL_LANDING_PAGE_PATTERNS : [],
    custom: typeof LOCAL_CUSTOM_GROUPS !== 'undefined' && Array.isArray(LOCAL_CUSTOM_GROUPS)
      ? LOCAL_CUSTOM_GROUPS : [],
  };
}

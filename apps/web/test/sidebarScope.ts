const allThreadsKey = "t3code:sidebar-all-threads";
export function allThreadsScope() {
  const previous = localStorage.getItem(allThreadsKey);
  localStorage.setItem(allThreadsKey, "true");
  return {
    [Symbol.dispose]() {
      if (previous === null) localStorage.removeItem(allThreadsKey);
      else localStorage.setItem(allThreadsKey, previous);
    },
  };
}

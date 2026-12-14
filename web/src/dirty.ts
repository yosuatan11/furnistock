// Registry form belum tersimpan: view mendaftarkan pemeriksa dirty,
// App memeriksa sebelum pindah menu.
const checkers = new Map<string, () => boolean>()

export function registerDirty(key: string, fn: () => boolean) {
  checkers.set(key, fn)
  return () => {
    if (checkers.get(key) === fn) checkers.delete(key)
  }
}

export function anyDirty(): boolean {
  for (const fn of checkers.values()) {
    try {
      if (fn()) return true
    } catch {
      // abaikan pemeriksa yang gagal
    }
  }
  return false
}

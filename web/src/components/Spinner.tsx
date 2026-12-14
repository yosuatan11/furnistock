import React from 'react'

export const Spinner: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <span
    aria-hidden
    className="inline-block rounded-full border-2 border-current border-t-transparent animate-spin shrink-0"
    style={{ width: size, height: size }}
  />
)

export const SavingLabel: React.FC<{ saving: boolean; label: string }> = ({ saving, label }) =>
  saving ? (
    <span className="inline-flex items-center justify-center gap-1.5">
      <Spinner />
      Menyimpan…
    </span>
  ) : (
    <>{label}</>
  )

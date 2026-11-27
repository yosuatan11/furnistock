import React from 'react'

const CAT_STYLES: Record<string, string> = {
  Kursi: 'bg-[#F5EDE4] text-[#8C4A27] border-[#E8D8C8]',
  Bangku: 'bg-[#EEF2EB] text-[#3E5C3A] border-[#D8E2D2]',
  Lemari: 'bg-[#EFECE8] text-[#4F473E] border-[#DDD7CF]',
  Kasur: 'bg-[#EDF1F5] text-[#38506B] border-[#D5DFE8]',
  Meja: 'bg-[#F6EFE2] text-[#855A1E] border-[#E8DBC2]',
}

export const FurnitureThumb: React.FC<{ category: string; compact?: boolean }> = ({
  category,
  compact = false,
}) => {
  const size = compact ? 'w-7 h-7' : 'w-9 h-9'
  const iconSize = compact ? 14 : 16
  const tone = CAT_STYLES[category] || 'bg-[#F3EFEA] text-[#575652] border-[#E2DDD5]'

  const renderIcon = () => {
    switch (category) {
      case 'Kursi':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M7 11V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6M5 11h14v4H5zM7 15v6M17 15v6" />
          </svg>
        )
      case 'Bangku':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M5 10h14M7 10l-2 11M17 10l2 11M6 16h12" />
          </svg>
        )
      case 'Lemari':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <rect x="4" y="3" width="16" height="18" rx="1" />
            <path d="M12 3v18M9 11v2M15 11v2" />
          </svg>
        )
      case 'Kasur':
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M3 17v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5M3 14h18M5 10V7a1 1 0 0 1 1-1h5v4M13 10V6h5a1 1 0 0 1 1 1v3" />
          </svg>
        )
      default:
        return (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M3 9h18M5 9v10M19 9v10M5 13h14" />
          </svg>
        )
    }
  }

  return (
    <span
      className={`${size} rounded-md border grid place-items-center shrink-0 ${tone}`}
      aria-hidden="true"
    >
      {renderIcon()}
    </span>
  )
}

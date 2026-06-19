import React, { useState } from 'react'

export interface MediaBrowserProps {
  onSelectMedia: (name: string) => void
}

export const MediaBrowser: React.FC<MediaBrowserProps> = ({ onSelectMedia }) => {
  const [activeCategory, setActiveCategory] = useState<'loops' | 'themes' | 'scriptures'>('loops')

  const mediaItems = {
    loops: [
      { id: 'loop1', name: 'Ambient Purple Motion', thumbnail: '🟣' },
      { id: 'loop2', name: 'Ethereal Cloud Slow', thumbnail: '☁️' },
      { id: 'loop3', name: 'Golden Particle Spark', thumbnail: '✨' },
      { id: 'loop4', name: 'Midnight Deep Blue Wave', thumbnail: '🌊' }
    ],
    themes: [
      { id: 'theme1', name: 'Modern Minimal Sans', thumbnail: '🔤' },
      { id: 'theme2', name: 'Bold Worship Drop', thumbnail: '📰' },
      { id: 'theme3', name: 'Classic Serif Bordered', thumbnail: '📖' }
    ],
    scriptures: [
      { id: 'scrip1', name: 'Genesis 1:1 (KJV)', thumbnail: '📜' },
      { id: 'scrip2', name: 'John 3:16 (ESV)', thumbnail: '📜' },
      { id: 'scrip3', name: 'Psalm 23:1 (NIV)', thumbnail: '📜' }
    ]
  }

  return (
    <div className="flex flex-col h-full bg-background-elevated select-none">
      {/* Categories header */}
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between">
        <div className="flex gap-sm">
          {(['loops', 'themes', 'scriptures'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`text-xs font-semibold capitalize transition-all duration-fast ${
                activeCategory === cat
                  ? 'text-action-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-text-muted font-mono">Media Assets Browser</span>
      </div>

      {/* Grid of items */}
      <div className="flex-1 overflow-x-auto p-md flex gap-md items-center min-w-0">
        {mediaItems[activeCategory].map((item) => (
          <div
            key={item.id}
            onClick={() => onSelectMedia(item.name)}
            className="flex-shrink-0 w-32 h-[100px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-between cursor-pointer transition-all duration-fast hover:shadow-sm"
          >
            <div className="text-xl flex items-center justify-center h-12 bg-background-secondary rounded-sm">
              {item.thumbnail}
            </div>
            <div className="text-[10px] font-semibold text-text-secondary truncate text-center">
              {item.name}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

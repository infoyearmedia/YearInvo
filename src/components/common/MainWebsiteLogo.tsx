import React from 'react';

interface MainWebsiteLogoProps {
  className?: string;
  size?: number;
  showText?: boolean;
  customUrl?: string;
  siteName?: string;
  subName?: string;
}

export const MainWebsiteLogo: React.FC<MainWebsiteLogoProps> = ({
  className = '',
  size = 36,
  showText = false,
  customUrl = '',
  siteName = 'YearInvo',
  subName,
}) => {
  const isBn = (() => { try { return (localStorage.getItem('biz_language') || localStorage.getItem('biz_landing_language')) === 'bn'; } catch { return false; } })();
  const subNameDisplay = subName ?? (isBn ? 'Year Media-র তৈরি' : 'by Year Media');
  if (customUrl) {
    return (
      <div className={`inline-flex items-center gap-2.5 ${className}`}>
        <img
          src={customUrl}
          alt={siteName}
          style={{ width: size, height: size }}
          className="object-contain shrink-0 rounded-xl"
        />
        {showText && (
          <div className="flex flex-col">
            <span className="font-black tracking-tight leading-none text-slate-900 dark:text-white text-base">
              {siteName}
            </span>
            {subNameDisplay && (
              <span className="text-[10px] font-extrabold text-[#ff5c01] tracking-wider uppercase mt-0.5">
                {subNameDisplay}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      {/* Official YearInvo logo supplied by Boss (public/logo.svg embeds the exact PNG) */}
      <img
        src="/logo.svg"
        alt={siteName}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-2xl drop-shadow-md object-cover"
      />

      {showText && (
        <div className="flex flex-col">
          <span className="font-black tracking-tight leading-none text-slate-900 dark:text-white text-base">
            {siteName}
          </span>
          {subNameDisplay && (
            <span className="text-[10px] font-extrabold text-[#ff5c01] tracking-wider uppercase mt-0.5">
              {subNameDisplay}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

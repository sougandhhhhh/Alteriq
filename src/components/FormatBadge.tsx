import React from "react";
import {
  FileText,
  FileType2,
  BookOpen,
  Presentation,
  FileSpreadsheet,
  Table2,
  AlignLeft,
  FileCode2,
  Globe,
  Braces,
  FileJson2,
  Image as ImageIcon,
  Camera,
  Sparkles,
  Clapperboard,
  Film,
  Video,
  AudioLines,
  Music2,
  Disc3,
  Radio,
  Waves,
  File,
} from "lucide-react";

export interface FormatVisual {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  tileClass: string;
  iconClass: string;
  tagClass: string;
}

export const FORMAT_VISUALS: Record<string, FormatVisual> = {
  pdf: {
    icon: FileText,
    tileClass: "bg-[#E5371F]/12 border-[#E5371F]/30 dark:bg-[#FF5A3D]/15 dark:border-[#FF5A3D]/35",
    iconClass: "text-[#C92D17] dark:text-[#FF6B52]",
    tagClass: "bg-[#E5371F]/12 text-[#C92D17] border-[#E5371F]/25 dark:bg-[#FF5A3D]/15 dark:text-[#FF846E] dark:border-[#FF5A3D]/30",
  },
  docx: {
    icon: FileType2,
    tileClass: "bg-[#2563EB]/12 border-[#2563EB]/30 dark:bg-[#60A5FA]/15 dark:border-[#60A5FA]/30",
    iconClass: "text-[#1D4ED8] dark:text-[#60A5FA]",
    tagClass: "bg-[#2563EB]/12 text-[#1D4ED8] border-[#2563EB]/25 dark:bg-[#60A5FA]/15 dark:text-[#93C5FD] dark:border-[#60A5FA]/30",
  },
  odt: {
    icon: FileText,
    tileClass: "bg-[#0284C7]/12 border-[#0284C7]/30 dark:bg-[#38BDF8]/15 dark:border-[#38BDF8]/30",
    iconClass: "text-[#0369A1] dark:text-[#38BDF8]",
    tagClass: "bg-[#0284C7]/12 text-[#0369A1] border-[#0284C7]/25 dark:bg-[#38BDF8]/15 dark:text-[#7DD3FC] dark:border-[#38BDF8]/30",
  },
  epub: {
    icon: BookOpen,
    tileClass: "bg-[#7C3AED]/12 border-[#7C3AED]/30 dark:bg-[#A78BFA]/15 dark:border-[#A78BFA]/30",
    iconClass: "text-[#6D28D9] dark:text-[#A78BFA]",
    tagClass: "bg-[#7C3AED]/12 text-[#6D28D9] border-[#7C3AED]/25 dark:bg-[#A78BFA]/15 dark:text-[#C4B5FD] dark:border-[#A78BFA]/30",
  },
  pptx: {
    icon: Presentation,
    tileClass: "bg-[#EA580C]/12 border-[#EA580C]/30 dark:bg-[#FB923C]/15 dark:border-[#FB923C]/30",
    iconClass: "text-[#C2410C] dark:text-[#FB923C]",
    tagClass: "bg-[#EA580C]/12 text-[#C2410C] border-[#EA580C]/25 dark:bg-[#FB923C]/15 dark:text-[#FDBA74] dark:border-[#FB923C]/30",
  },
  xlsx: {
    icon: FileSpreadsheet,
    tileClass: "bg-[#15803D]/12 border-[#15803D]/30 dark:bg-[#4ADE80]/15 dark:border-[#4ADE80]/30",
    iconClass: "text-[#15803D] dark:text-[#4ADE80]",
    tagClass: "bg-[#15803D]/12 text-[#15803D] border-[#15803D]/25 dark:bg-[#4ADE80]/15 dark:text-[#86EFAC] dark:border-[#4ADE80]/30",
  },
  csv: {
    icon: Table2,
    tileClass: "bg-[#059669]/12 border-[#059669]/30 dark:bg-[#34D399]/15 dark:border-[#34D399]/30",
    iconClass: "text-[#047857] dark:text-[#34D399]",
    tagClass: "bg-[#059669]/12 text-[#047857] border-[#059669]/25 dark:bg-[#34D399]/15 dark:text-[#6EE7B7] dark:border-[#34D399]/30",
  },
  tsv: {
    icon: Table2,
    tileClass: "bg-[#0D9488]/12 border-[#0D9488]/30 dark:bg-[#2DD4BF]/15 dark:border-[#2DD4BF]/30",
    iconClass: "text-[#0F766E] dark:text-[#2DD4BF]",
    tagClass: "bg-[#0D9488]/12 text-[#0F766E] border-[#0D9488]/25 dark:bg-[#2DD4BF]/15 dark:text-[#5EEAD4] dark:border-[#2DD4BF]/30",
  },
  txt: {
    icon: AlignLeft,
    tileClass: "bg-[#475569]/12 border-[#475569]/28 dark:bg-[#94A3B8]/15 dark:border-[#94A3B8]/30",
    iconClass: "text-[#334155] dark:text-[#CBD5E1]",
    tagClass: "bg-[#475569]/12 text-[#334155] border-[#475569]/25 dark:bg-[#94A3B8]/15 dark:text-[#CBD5E1] dark:border-[#94A3B8]/30",
  },
  md: {
    icon: FileCode2,
    tileClass: "bg-[#1E293B]/12 border-[#1E293B]/28 dark:bg-[#E2E8F0]/12 dark:border-[#E2E8F0]/28",
    iconClass: "text-[#0F172A] dark:text-[#F1F5F9]",
    tagClass: "bg-[#1E293B]/12 text-[#0F172A] border-[#1E293B]/25 dark:bg-[#E2E8F0]/12 dark:text-[#E2E8F0] dark:border-[#E2E8F0]/25",
  },
  html: {
    icon: Globe,
    tileClass: "bg-[#DC2626]/10 border-[#DC2626]/28 dark:bg-[#F87171]/15 dark:border-[#F87171]/30",
    iconClass: "text-[#B91C1C] dark:text-[#F87171]",
    tagClass: "bg-[#DC2626]/10 text-[#B91C1C] border-[#DC2626]/25 dark:bg-[#F87171]/15 dark:text-[#FCA5A5] dark:border-[#F87171]/30",
  },
  json: {
    icon: Braces,
    tileClass: "bg-[#CA8A04]/12 border-[#CA8A04]/30 dark:bg-[#FACC15]/15 dark:border-[#FACC15]/30",
    iconClass: "text-[#A16207] dark:text-[#FACC15]",
    tagClass: "bg-[#CA8A04]/12 text-[#A16207] border-[#CA8A04]/25 dark:bg-[#FACC15]/15 dark:text-[#FDE047] dark:border-[#FACC15]/30",
  },
  yaml: {
    icon: FileJson2,
    tileClass: "bg-[#BE185D]/12 border-[#BE185D]/30 dark:bg-[#F472B6]/15 dark:border-[#F472B6]/30",
    iconClass: "text-[#9D174D] dark:text-[#F472B6]",
    tagClass: "bg-[#BE185D]/12 text-[#9D174D] border-[#BE185D]/25 dark:bg-[#F472B6]/15 dark:text-[#F9A8D4] dark:border-[#F472B6]/30",
  },
  jpg: {
    icon: Camera,
    tileClass: "bg-[#D97706]/12 border-[#D97706]/30 dark:bg-[#FBBF24]/15 dark:border-[#FBBF24]/30",
    iconClass: "text-[#B45309] dark:text-[#FBBF24]",
    tagClass: "bg-[#D97706]/12 text-[#B45309] border-[#D97706]/25 dark:bg-[#FBBF24]/15 dark:text-[#FCD34D] dark:border-[#FBBF24]/30",
  },
  jpeg: {
    icon: Camera,
    tileClass: "bg-[#C2410C]/12 border-[#C2410C]/30 dark:bg-[#FB923C]/15 dark:border-[#FB923C]/30",
    iconClass: "text-[#9A3412] dark:text-[#FB923C]",
    tagClass: "bg-[#C2410C]/12 text-[#9A3412] border-[#C2410C]/25 dark:bg-[#FB923C]/15 dark:text-[#FDBA74] dark:border-[#FB923C]/30",
  },
  png: {
    icon: ImageIcon,
    tileClass: "bg-[#0891B2]/12 border-[#0891B2]/30 dark:bg-[#22D3EE]/15 dark:border-[#22D3EE]/30",
    iconClass: "text-[#0E7490] dark:text-[#22D3EE]",
    tagClass: "bg-[#0891B2]/12 text-[#0E7490] border-[#0891B2]/25 dark:bg-[#22D3EE]/15 dark:text-[#67E8F9] dark:border-[#22D3EE]/30",
  },
  webp: {
    icon: Sparkles,
    tileClass: "bg-[#65A30D]/12 border-[#65A30D]/30 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/30",
    iconClass: "text-[#4D7C0F] dark:text-[#A3E635]",
    tagClass: "bg-[#65A30D]/12 text-[#4D7C0F] border-[#65A30D]/25 dark:bg-[#A3E635]/15 dark:text-[#BEF264] dark:border-[#A3E635]/30",
  },
  gif: {
    icon: Film,
    tileClass: "bg-[#9333EA]/12 border-[#9333EA]/30 dark:bg-[#C084FC]/15 dark:border-[#C084FC]/30",
    iconClass: "text-[#7E22CE] dark:text-[#C084FC]",
    tagClass: "bg-[#9333EA]/12 text-[#7E22CE] border-[#9333EA]/25 dark:bg-[#C084FC]/15 dark:text-[#D8B4FE] dark:border-[#C084FC]/30",
  },
  heic: {
    icon: Camera,
    tileClass: "bg-[#4F46E5]/12 border-[#4F46E5]/30 dark:bg-[#818CF8]/15 dark:border-[#818CF8]/30",
    iconClass: "text-[#4338CA] dark:text-[#818CF8]",
    tagClass: "bg-[#4F46E5]/12 text-[#4338CA] border-[#4F46E5]/25 dark:bg-[#818CF8]/15 dark:text-[#A5B4FC] dark:border-[#818CF8]/30",
  },
  avif: {
    icon: ImageIcon,
    tileClass: "bg-[#DB2777]/12 border-[#DB2777]/30 dark:bg-[#F472B6]/15 dark:border-[#F472B6]/30",
    iconClass: "text-[#BE185D] dark:text-[#F472B6]",
    tagClass: "bg-[#DB2777]/12 text-[#BE185D] border-[#DB2777]/25 dark:bg-[#F472B6]/15 dark:text-[#F9A8D4] dark:border-[#F472B6]/30",
  },
  mp3: {
    icon: Music2,
    tileClass: "bg-[#E11D48]/12 border-[#E11D48]/30 dark:bg-[#FB7185]/15 dark:border-[#FB7185]/30",
    iconClass: "text-[#BE123C] dark:text-[#FB7185]",
    tagClass: "bg-[#E11D48]/12 text-[#BE123C] border-[#E11D48]/25 dark:bg-[#FB7185]/15 dark:text-[#FDA4AF] dark:border-[#FB7185]/30",
  },
  wav: {
    icon: AudioLines,
    tileClass: "bg-[#0284C7]/12 border-[#0284C7]/30 dark:bg-[#38BDF8]/15 dark:border-[#38BDF8]/30",
    iconClass: "text-[#0369A1] dark:text-[#38BDF8]",
    tagClass: "bg-[#0284C7]/12 text-[#0369A1] border-[#0284C7]/25 dark:bg-[#38BDF8]/15 dark:text-[#7DD3FC] dark:border-[#38BDF8]/30",
  },
  ogg: {
    icon: Radio,
    tileClass: "bg-[#7C3AED]/12 border-[#7C3AED]/30 dark:bg-[#A78BFA]/15 dark:border-[#A78BFA]/30",
    iconClass: "text-[#6D28D9] dark:text-[#A78BFA]",
    tagClass: "bg-[#7C3AED]/12 text-[#6D28D9] border-[#7C3AED]/25 dark:bg-[#A78BFA]/15 dark:text-[#C4B5FD] dark:border-[#A78BFA]/30",
  },
  flac: {
    icon: Disc3,
    tileClass: "bg-[#16A34A]/12 border-[#16A34A]/30 dark:bg-[#4ADE80]/15 dark:border-[#4ADE80]/30",
    iconClass: "text-[#15803D] dark:text-[#4ADE80]",
    tagClass: "bg-[#16A34A]/12 text-[#15803D] border-[#16A34A]/25 dark:bg-[#4ADE80]/15 dark:text-[#86EFAC] dark:border-[#4ADE80]/30",
  },
  m4a: {
    icon: Waves,
    tileClass: "bg-[#EC4899]/12 border-[#EC4899]/30 dark:bg-[#F472B6]/15 dark:border-[#F472B6]/30",
    iconClass: "text-[#BE185D] dark:text-[#F472B6]",
    tagClass: "bg-[#EC4899]/12 text-[#BE185D] border-[#EC4899]/25 dark:bg-[#F472B6]/15 dark:text-[#F9A8D4] dark:border-[#F472B6]/30",
  },
  mp4: {
    icon: Video,
    tileClass: "bg-[#2563EB]/12 border-[#2563EB]/30 dark:bg-[#60A5FA]/15 dark:border-[#60A5FA]/30",
    iconClass: "text-[#1D4ED8] dark:text-[#60A5FA]",
    tagClass: "bg-[#2563EB]/12 text-[#1D4ED8] border-[#2563EB]/25 dark:bg-[#60A5FA]/15 dark:text-[#93C5FD] dark:border-[#60A5FA]/30",
  },
  webm: {
    icon: Clapperboard,
    tileClass: "bg-[#0D9488]/12 border-[#0D9488]/30 dark:bg-[#2DD4BF]/15 dark:border-[#2DD4BF]/30",
    iconClass: "text-[#0F766E] dark:text-[#2DD4BF]",
    tagClass: "bg-[#0D9488]/12 text-[#0F766E] border-[#0D9488]/25 dark:bg-[#2DD4BF]/15 dark:text-[#5EEAD4] dark:border-[#2DD4BF]/30",
  },
  mov: {
    icon: Film,
    tileClass: "bg-[#475569]/12 border-[#475569]/30 dark:bg-[#94A3B8]/15 dark:border-[#94A3B8]/30",
    iconClass: "text-[#334155] dark:text-[#CBD5E1]",
    tagClass: "bg-[#475569]/12 text-[#334155] border-[#475569]/25 dark:bg-[#94A3B8]/15 dark:text-[#CBD5E1] dark:border-[#94A3B8]/30",
  },
  avi: {
    icon: Video,
    tileClass: "bg-[#B45309]/12 border-[#B45309]/30 dark:bg-[#FBBF24]/15 dark:border-[#FBBF24]/30",
    iconClass: "text-[#92400E] dark:text-[#FBBF24]",
    tagClass: "bg-[#B45309]/12 text-[#92400E] border-[#B45309]/25 dark:bg-[#FBBF24]/15 dark:text-[#FCD34D] dark:border-[#FBBF24]/30",
  },
  mkv: {
    icon: Clapperboard,
    tileClass: "bg-[#4338CA]/12 border-[#4338CA]/30 dark:bg-[#818CF8]/15 dark:border-[#818CF8]/30",
    iconClass: "text-[#3730A3] dark:text-[#818CF8]",
    tagClass: "bg-[#4338CA]/12 text-[#3730A3] border-[#4338CA]/25 dark:bg-[#818CF8]/15 dark:text-[#A5B4FC] dark:border-[#818CF8]/30",
  },
  zip: {
    icon: File,
    tileClass: "bg-[#71717A]/12 border-[#71717A]/30 dark:bg-[#A1A1AA]/15 dark:border-[#A1A1AA]/30",
    iconClass: "text-[#3F3F46] dark:text-[#D4D4D8]",
    tagClass: "bg-[#71717A]/12 text-[#3F3F46] border-[#71717A]/25 dark:bg-[#A1A1AA]/15 dark:text-[#D4D4D8] dark:border-[#A1A1AA]/30",
  },
};

export function getFormatVisual(format: string): FormatVisual {
  return (
    FORMAT_VISUALS[format.toLowerCase()] ?? {
      icon: File,
      tileClass: "bg-primary/10 border-primary/25",
      iconClass: "text-primary",
      tagClass: "bg-primary/12 text-[var(--link)] border-primary/25",
    }
  );
}

/** Custom geometric WebAssembly / worker chip mark */
export function WasmChipMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="4" width="24" height="24" rx="5" fill="#654FF0" />
      <path d="M13 4a3 3 0 0 0 6 0" fill="#F4F1EA" />
      <text
        x="16"
        y="22.5"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="10.5"
        fontWeight="800"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        letterSpacing="-0.5"
      >
        WA
      </text>
    </svg>
  );
}

/** Custom geometric format-bridge mark */
export function FormatPairsMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="6" width="12" height="14" rx="2.5" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="17" y="12" width="12" height="14" rx="2.5" fill="#E5371F" />
      <path d="M14 10h5m0 0-2.5-2.5M19 10l-2.5 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 22h-5m0 0 2.5-2.5M13 22l2.5 2.5" stroke="#E5371F" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Custom geometric local-device shield mark */
export function LocalDeviceMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="6" width="24" height="16" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M2 25h28" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="14" r="3.5" fill="#15803D" />
      <circle cx="16" cy="14" r="6" stroke="#15803D" strokeWidth="1.2" opacity="0.35" />
    </svg>
  );
}

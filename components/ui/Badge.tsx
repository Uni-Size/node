import type { ReactNode } from 'react';
import type { PatternGender, Season } from '@prisma/client';
import { genderLabel, seasonLabel } from '@/lib/presentation';

export interface BadgeProps {
  children: ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info';
  size?: 'small' | 'medium';
}

const variantStyles = {
  default: 'bg-gray-100 text-gray-700',
  success: 'bg-green-050 text-green-700',
  warning: 'bg-yellow-050 text-yellow-700',
  error: 'bg-red-050 text-red-700',
  info: 'bg-blue-050 text-blue-700',
};

const sizeStyles = {
  small: 'px-2 py-0.5 text-12',
  medium: 'px-3 py-1 text-14',
};

export const Badge = ({
  children,
  variant = 'default',
  size = 'medium',
}: BadgeProps) => {
  return (
    <span className={`inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap ${variantStyles[variant]} ${sizeStyles[size]}`}>
      {children}
    </span>
  );
};

// 계절은 패턴 값이지만 품목·패턴 화면 모두에서 같은 색으로 보여 준다(동복 파랑, 하복 노랑)
export const SeasonBadge = ({ season }: { season: Season }) => (
  <Badge size="small" variant={season === "WINTER" ? "info" : "warning"}>{seasonLabel[season]}</Badge>
);

// 성별: 남 초록(동복 파랑과 구분), 여 빨강(연한 톤), 공용 회색
const genderVariant: Record<PatternGender, BadgeProps['variant']> = { MALE: 'success', FEMALE: 'error', UNISEX: 'default' };
export const GenderBadge = ({ gender }: { gender: PatternGender }) => (
  <Badge size="small" variant={genderVariant[gender]}>{genderLabel[gender]}</Badge>
);

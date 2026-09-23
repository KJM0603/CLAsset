import { useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import useModalDialog from '@/components/ui/useModalDialog';
import type { AssetResponse, AssetType } from './types';

interface AssetPickerDialogProps {
  type: AssetType;
  items: AssetResponse[];
  selectedCodes: string[];
  title?: string;
  description?: string;
  onClose: () => void;
  onConfirm: (codes: string[]) => void;
}

export default function AssetPickerDialog({
  type,
  items,
  selectedCodes,
  title,
  description,
  onClose,
  onConfirm,
}: AssetPickerDialogProps) {
  const [query, setQuery] = useState('');
  // 목록이 수백 개라 코드순·이름순으로는 담으려는 주요 종목에 닿지 못한다. 서버가 규모
  // (시가총액·순자산총액) 내림차순으로 내려주므로 기본값은 그 순서를 그대로 쓴다.
  const [sort, setSort] = useState<'size' | 'code' | 'name'>('size');
  // 빈 배열이 '전체'다. 분류는 겹치지 않으므로 여러 개를 고르면 합집합이 된다.
  const [categories, setCategories] = useState<string[]>([]);
  // 소분류는 대분류 하나를 고른 뒤에만 고를 수 있어 홑값이다. null 이 '전체'.
  const [industry, setIndustry] = useState<string | null>(null);
  const [selected, setSelected] = useState(selectedCodes);
  const { ref: dialogRef, onKeyDown: onDialogKeyDown } =
    useModalDialog<HTMLDivElement>(onClose);
  const label = type === 'ETF' ? 'ETF' : '단일종목';
  const toggle = (code: string) =>
    setSelected((current) =>
      current.includes(code)
        ? current.filter((value) => value !== code)
        : [...current, code],
    );
  const OTHER = '기타';
  /*
    거르기 모양이 목록마다 다르다. 단일종목은 WICS 대분류 10개 아래 소분류가 73개라 칩으로는
    소분류에 닿지 못해 연동 드롭다운을 쓴다. ETF는 분류가 3개뿐이라 드롭다운이면 열어봐야
    알 수 있게 되므로 칩이 낫다.
  */
  const usesDropdown = type === 'STOCK';
  /** 서버가 규모순으로 주므로 등장 순서가 곧 "대표 종목이 큰 분류" 순이다. */
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      const key = item.category ?? OTHER;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts];
  }, [items]);
  /** 고른 대분류 안의 소분류만 센다. 대분류를 안 골랐으면 고를 것이 없다. */
  const industryCounts = useMemo(() => {
    if (categories.length !== 1) return [];
    const counts = new Map<string, number>();
    for (const item of items) {
      if ((item.category ?? OTHER) !== categories[0] || !item.industry)
        continue;
      counts.set(item.industry, (counts.get(item.industry) ?? 0) + 1);
    }
    return [...counts];
  }, [items, categories]);
  const pickCategory = (value: string) => {
    setCategories(value ? [value] : []);
    // 대분류가 바뀌면 이전 소분류는 그 안에 없다. 빈 목록이 뜨기 전에 먼저 푼다.
    setIndustry(null);
  };
  const visibleItems = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('ko-KR');
    return (
      items
        .filter(
          (item) =>
            (categories.length === 0 ||
              categories.includes(item.category ?? OTHER)) &&
            (!industry || item.industry === industry) &&
            (!needle ||
              item.code.toLocaleLowerCase('ko-KR').includes(needle) ||
              item.name.toLocaleLowerCase('ko-KR').includes(needle)),
        )
        .slice()
        // 규모순은 서버가 준 순서다. Array.prototype.sort 는 안정 정렬이라 0을 주면 그대로 남는다.
        .sort((a, b) => {
          if (sort === 'size') return 0;
          return sort === 'code'
            ? a.code.localeCompare(b.code)
            : a.name.localeCompare(b.name, 'ko-KR');
        })
    );
  }, [items, query, sort, categories, industry]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-0 sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        onKeyDown={onDialogKeyDown}
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-picker-title"
        className="flex h-svh max-h-none w-full max-w-4xl flex-col bg-card shadow-lg sm:h-auto sm:max-h-[85svh] sm:rounded-card"
      >
        <div className="border-b border-border p-5">
          <div className="flex items-center justify-between gap-4">
            <h2 id="asset-picker-title" className="text-title text-text-1">
              {title ?? `${label}를 골라요`}
            </h2>
            <Button type="button" variant="text" onClick={onClose}>
              닫기
            </Button>
          </div>
          <p className="mt-1 text-caption text-text-3">
            {description ??
              '종목은 시작일 기준으로 조회해요. 여러 개를 선택할 수 있어요.'}
          </p>
          <input
            autoFocus
            aria-label="종목명 또는 코드 검색"
            placeholder="종목명 또는 코드 검색"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="mt-4 h-control w-full rounded-control border border-border px-4"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-caption text-text-3">
              {visibleItems.length}개 · {selected.length}개 선택
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={sort === 'size' ? 'primary' : 'secondary'}
                onClick={() => setSort('size')}
              >
                규모순
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sort === 'code' ? 'primary' : 'secondary'}
                onClick={() => setSort('code')}
              >
                코드순
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sort === 'name' ? 'primary' : 'secondary'}
                onClick={() => setSort('name')}
              >
                이름순
              </Button>
            </div>
          </div>
          {/* 규모는 분석 시작일 시점 값이 아니다. 기준을 밝히지 않으면 2015년 구간에서 오해를 부른다. */}
          {sort === 'size' && (
            <p className="mt-2 text-caption text-text-3">
              규모는 {type === 'ETF' ? '순자산총액' : '시가총액'}이 큰 순이고,
              분석 시작일이 아니라 최근 시점 기준이에요.
            </p>
          )}
          {/* 거르기는 정렬과 직교한다. ETF 칩은 3개뿐이지만 좁은 화면에서는 가로 스크롤로 둔다. */}
          {categoryCounts.length > 1 && usesDropdown && (
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="min-w-0 flex-1 basis-full text-caption text-text-3 sm:basis-0">
                업종
                <select
                  aria-label="업종 거르기"
                  value={categories[0] ?? ''}
                  onChange={(event) => pickCategory(event.target.value)}
                  className="mt-1 h-control w-full rounded-control border border-border bg-card px-3 text-body text-text-1"
                >
                  <option value="">전체</option>
                  {/* 개수는 아래 "N개 · M개 선택"이 이미 알려 준다. 항목 이름만 둔다. */}
                  {categoryCounts.map(([category]) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
              {/* 소분류는 73개라 대분류로 좁힌 뒤에만 고를 수 있다. 좁히기 전에는 무엇을 고를지 알려 준다. */}
              <label className="min-w-0 flex-1 basis-full text-caption text-text-3 sm:basis-0">
                세부 업종
                <select
                  aria-label="세부 업종 거르기"
                  value={industry ?? ''}
                  disabled={industryCounts.length === 0}
                  onChange={(event) => setIndustry(event.target.value || null)}
                  className="mt-1 h-control w-full rounded-control border border-border bg-card px-3 text-body text-text-1 disabled:bg-surface-1 disabled:text-text-3"
                >
                  <option value="">
                    {industryCounts.length === 0
                      ? '업종을 먼저 골라 주세요'
                      : '전체'}
                  </option>
                  {industryCounts.map(([name]) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {categoryCounts.length > 1 && !usesDropdown && (
            <div
              role="group"
              aria-label="ETF 유형 거르기"
              className="mt-3 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-x-visible"
            >
              <Button
                type="button"
                size="sm"
                variant={categories.length === 0 ? 'primary' : 'secondary'}
                aria-pressed={categories.length === 0}
                className="shrink-0"
                onClick={() => setCategories([])}
              >
                전체 {items.length}
              </Button>
              {categoryCounts.map(([category, count]) => {
                const on = categories.includes(category);
                return (
                  <Button
                    key={category}
                    type="button"
                    size="sm"
                    variant={on ? 'primary' : 'secondary'}
                    aria-pressed={on}
                    className="shrink-0"
                    onClick={() =>
                      setCategories((current) =>
                        on
                          ? current.filter((value) => value !== category)
                          : [...current, category],
                      )
                    }
                  >
                    {category} {count}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {visibleItems.length === 0 ? (
              // 거르기를 켜 둔 것을 잊고 검색어만 고치면 계속 빈 목록이 나온다.
              <p className="rounded-control bg-surface-1 p-5 text-center text-text-3">
                {categories.length > 0 || industry
                  ? `고른 분류에 맞는 종목이 없어요. 분류를 '전체'로 되돌리거나 검색어를 확인해 주세요.`
                  : '검색 결과가 없어요. 종목명이나 코드를 다시 확인해 주세요.'}
              </p>
            ) : (
              <div className="space-y-2">
                {visibleItems.map((item) => {
                  const checked = selected.includes(item.code);
                  return (
                    <label
                      key={item.code}
                      className={`flex cursor-pointer items-center gap-3 rounded-control border p-4 ${checked ? 'border-primary bg-tint' : 'border-border'}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(item.code)}
                      />
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate">{item.name}</strong>
                        {/* 대분류만 칩으로 거르므로, 더 구체적인 소분류는 여기서 알려준다. */}
                        <span className="block truncate text-caption text-text-3">
                          {item.code}
                          {item.industry && ` · ${item.industry}`}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          {/* 목록이 길어 선택한 종목을 다시 찾기 어렵다. 여기서 바로 해제한다. */}
          <section
            aria-labelledby="asset-picker-selected"
            className="order-first max-h-44 shrink-0 overflow-y-auto border-b border-border bg-surface-1 p-5 sm:order-none sm:max-h-none sm:w-72 sm:border-b-0 sm:border-l"
          >
            <h3
              id="asset-picker-selected"
              className="text-caption font-bold text-text-3"
            >
              고른 {label} {selected.length}개
            </h3>
            {selected.length === 0 ? (
              <p className="mt-3 text-caption text-text-3">
                아직 고른 종목이 없어요. 목록에서 골라 주세요.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {selected.map((code) => {
                  const name = items.find((item) => item.code === code)?.name;
                  return (
                    <li key={code}>
                      <button
                        type="button"
                        aria-label={`${name ?? code} 선택 해제`}
                        onClick={() => toggle(code)}
                        className="flex min-h-touch w-full items-center gap-2 rounded-control border border-primary bg-tint p-3 text-left hover:bg-card"
                      >
                        <span className="min-w-0 flex-1">
                          <strong className="block truncate text-caption text-text-1">
                            {name ?? code}
                          </strong>
                          {name && (
                            <span className="text-caption text-text-3">
                              {code}
                            </span>
                          )}
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-caption font-bold text-primary-hover"
                        >
                          ✕
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
        <div className="flex justify-end gap-2 border-t border-border p-5">
          <Button type="button" variant="secondary" onClick={onClose}>
            취소
          </Button>
          <Button type="button" onClick={() => onConfirm(selected)}>
            선택 완료
          </Button>
        </div>
      </div>
    </div>
  );
}

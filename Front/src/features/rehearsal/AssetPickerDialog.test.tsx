// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AssetPickerDialog from './AssetPickerDialog';

/** 서버는 규모(시가총액·순자산총액) 내림차순으로 준다. 코드순·이름순과 모두 다른 순서다. */
const items = [
  {
    code: '000040',
    name: 'KR모터스',
    category: '경기관련소비재',
    industry: '자동차',
  },
  {
    code: '000050',
    name: '경방',
    category: '경기관련소비재',
    industry: '섬유,의류,신발,호화품',
  },
  { code: '000020', name: '동화약품', category: '건강관리', industry: '제약' },
  { code: '000030', name: '프로필 없음', category: null, industry: null },
];

/** 목록 한 줄은 이름 + 코드 + WICS 소분류를 잇달아 보여준다. */
const SERVER_ORDER = [
  'KR모터스000040 · 자동차',
  '경방000050 · 섬유,의류,신발,호화품',
  '동화약품000020 · 제약',
  '프로필 없음000030',
];

afterEach(cleanup);

function setup(selectedCodes: string[] = []) {
  const onConfirm = vi.fn();
  render(
    <AssetPickerDialog
      type="STOCK"
      items={items}
      selectedCodes={selectedCodes}
      onClose={vi.fn()}
      onConfirm={onConfirm}
    />,
  );
  return onConfirm;
}

it('고른 종목을 따로 보여주고 목록을 뒤지지 않고 해제할 수 있다', async () => {
  const user = userEvent.setup();
  const onConfirm = setup(['000020']);

  expect(screen.getByText('고른 단일종목 1개')).toBeTruthy();

  await user.click(screen.getByRole('checkbox', { name: /경방/ }));
  expect(screen.getByText('고른 단일종목 2개')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '동화약품 선택 해제' }));
  expect(screen.getByText('고른 단일종목 1개')).toBeTruthy();
  expect(
    (screen.getByRole('checkbox', { name: /동화약품/ }) as HTMLInputElement)
      .checked,
  ).toBe(false);

  await user.click(screen.getByRole('button', { name: '선택 완료' }));
  expect(onConfirm).toHaveBeenCalledWith(['000050']);
});

it('기본은 서버가 준 규모순이고 코드순·이름순으로 다시 정렬한다', async () => {
  const user = userEvent.setup();
  setup();

  const names = () =>
    screen
      .getAllByRole('checkbox')
      .map((box) => box.closest('label')?.textContent);

  expect(names()).toEqual(SERVER_ORDER);

  await user.click(screen.getByRole('button', { name: '코드순' }));
  expect(names()).toEqual([
    '동화약품000020 · 제약',
    '프로필 없음000030',
    'KR모터스000040 · 자동차',
    '경방000050 · 섬유,의류,신발,호화품',
  ]);

  await user.click(screen.getByRole('button', { name: '이름순' }));
  expect(names()).toEqual([
    '경방000050 · 섬유,의류,신발,호화품',
    '동화약품000020 · 제약',
    '프로필 없음000030',
    'KR모터스000040 · 자동차',
  ]);

  // 규모순으로 돌아오면 다시 서버 순서다.
  await user.click(screen.getByRole('button', { name: '규모순' }));
  expect(names()).toEqual(SERVER_ORDER);
});

it('규모 기준이 분석 시작일이 아니라는 것을 규모순일 때만 알린다', async () => {
  const user = userEvent.setup();
  setup();

  expect(screen.getByText(/시가총액이 큰 순이고/)).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '이름순' }));
  expect(screen.queryByText(/시가총액이 큰 순이고/)).toBeNull();
});

it('아무것도 고르지 않았으면 빈 안내를 보여준다', () => {
  setup();

  expect(screen.getByText('고른 단일종목 0개')).toBeTruthy();
  expect(screen.getByText(/아직 고른 종목이 없어요/)).toBeTruthy();
});

it('업종으로 걸러내고 전체로 되돌린다', async () => {
  const user = userEvent.setup();
  setup();

  const names = () =>
    screen
      .getAllByRole('checkbox')
      .map((box) => box.closest('label')?.textContent);
  const sector = () =>
    screen.getByRole('combobox', {
      name: '업종 거르기',
    }) as HTMLSelectElement;

  // 분류를 모르는 종목도 '기타'로 닿을 수 있어야 목록에서 사라지지 않는다.
  // 개수는 '{n}개 · {m}개 선택'이 이미 알려 주므로 항목에는 이름만 둔다.
  expect([...sector().options].map((option) => option.textContent)).toEqual([
    '전체',
    '경기관련소비재',
    '건강관리',
    '기타',
  ]);

  await user.selectOptions(sector(), '건강관리');
  expect(names()).toEqual(['동화약품000020 · 제약']);
  expect(screen.getByText('1개 · 0개 선택')).toBeTruthy();

  await user.selectOptions(sector(), '기타');
  expect(names()).toEqual(['프로필 없음000030']);

  await user.selectOptions(sector(), '');
  expect(names()).toEqual(SERVER_ORDER);
});

it('세부 업종은 업종을 고른 뒤에만 고를 수 있다', async () => {
  const user = userEvent.setup();
  setup();

  const names = () =>
    screen
      .getAllByRole('checkbox')
      .map((box) => box.closest('label')?.textContent);
  const detail = () =>
    screen.getByRole('combobox', { name: '세부 업종 거르기' });

  expect((detail() as HTMLSelectElement).disabled).toBe(true);
  expect(screen.getByText('업종을 먼저 골라 주세요')).toBeTruthy();

  await user.selectOptions(
    screen.getByRole('combobox', { name: '업종 거르기' }),
    '경기관련소비재',
  );
  expect((detail() as HTMLSelectElement).disabled).toBe(false);
  expect(
    [...(detail() as HTMLSelectElement).options].map((o) => o.textContent),
  ).toEqual(['전체', '자동차', '섬유,의류,신발,호화품']);

  await user.selectOptions(detail(), '자동차');
  expect(names()).toEqual(['KR모터스000040 · 자동차']);

  // 업종을 바꾸면 이전 세부 업종은 그 안에 없다. 빈 목록 대신 풀린 상태로 돌아간다.
  await user.selectOptions(
    screen.getByRole('combobox', { name: '업종 거르기' }),
    '건강관리',
  );
  expect((detail() as HTMLSelectElement).value).toBe('');
  expect(names()).toEqual(['동화약품000020 · 제약']);
});

it('거른 분류에 맞는 종목이 없으면 거르기를 되돌리라고 알린다', async () => {
  const user = userEvent.setup();
  setup();

  await user.selectOptions(
    screen.getByRole('combobox', { name: '업종 거르기' }),
    '건강관리',
  );
  await user.type(
    screen.getByRole('textbox', { name: '종목명 또는 코드 검색' }),
    '경방',
  );

  expect(screen.getByText(/고른 분류에 맞는 종목이 없어요/)).toBeTruthy();
});

it('ETF 목록은 분류가 셋뿐이라 칩으로 거른다', async () => {
  const user = userEvent.setup();
  const etfItems = [
    {
      code: '069500',
      name: 'KODEX 200',
      category: '국내 시장지수',
      industry: null,
    },
    {
      code: '133690',
      name: 'TIGER 미국나스닥100',
      category: '해외 주식',
      industry: null,
    },
    {
      code: '091160',
      name: 'KODEX 반도체',
      category: '국내 업종·테마',
      industry: null,
    },
  ];
  render(
    <AssetPickerDialog
      type="ETF"
      items={etfItems}
      selectedCodes={[]}
      onClose={vi.fn()}
      onConfirm={vi.fn()}
    />,
  );

  expect(screen.queryByRole('combobox', { name: '업종 거르기' })).toBeNull();
  await user.click(screen.getByRole('button', { name: '해외 주식 1' }));
  expect(
    screen
      .getAllByRole('checkbox')
      .map((box) => box.closest('label')?.textContent),
  ).toEqual(['TIGER 미국나스닥100133690']);
});

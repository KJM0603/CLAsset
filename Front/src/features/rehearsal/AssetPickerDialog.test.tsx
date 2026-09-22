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

it('분류로 걸러내고 전체로 되돌린다', async () => {
  const user = userEvent.setup();
  setup();

  const names = () =>
    screen
      .getAllByRole('checkbox')
      .map((box) => box.closest('label')?.textContent);

  // 분류를 모르는 종목도 '기타'로 닿을 수 있어야 목록에서 사라지지 않는다.
  expect(screen.getByRole('button', { name: '전체 4' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '기타 1' })).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '건강관리 1' }));
  expect(names()).toEqual(['동화약품000020 · 제약']);
  expect(screen.getByText('1개 · 0개 선택')).toBeTruthy();

  // 분류는 겹치지 않으므로 여러 개를 고르면 합집합이다.
  await user.click(screen.getByRole('button', { name: '기타 1' }));
  expect(names()).toEqual(['동화약품000020 · 제약', '프로필 없음000030']);

  await user.click(screen.getByRole('button', { name: '전체 4' }));
  expect(names()).toEqual(SERVER_ORDER);
});

it('거른 분류에 맞는 종목이 없으면 거르기를 되돌리라고 알린다', async () => {
  const user = userEvent.setup();
  setup();

  await user.click(screen.getByRole('button', { name: '건강관리 1' }));
  await user.type(
    screen.getByRole('textbox', { name: '종목명 또는 코드 검색' }),
    '경방',
  );

  expect(screen.getByText(/고른 분류에 맞는 종목이 없어요/)).toBeTruthy();
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DatePicker from './DatePicker';

afterEach(cleanup);

describe('DatePicker', () => {
  it('연도와 월을 이동해 지원 범위 안의 날짜를 선택한다', async () => {
    const onChange = vi.fn();
    render(
      <DatePicker
        label="시작일"
        value=""
        min="1995-01-02"
        max="2025-12-31"
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /시작일 선택/ }));
    await userEvent.selectOptions(screen.getByLabelText('연도'), '2020');
    await userEvent.selectOptions(screen.getByLabelText('월'), '0');
    await userEvent.click(
      screen.getByRole('gridcell', { name: '2020년 1월 15일' }),
    );
    expect(onChange).toHaveBeenCalledWith('2020-01-15');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('지원 기간 밖의 날짜는 선택할 수 없다', async () => {
    render(
      <DatePicker
        label="시작일"
        value="1995-01-02"
        min="1995-01-02"
        max="2025-12-31"
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: /시작일 1995\.01\.02/ }),
    );
    expect(
      (
        screen.getByRole('gridcell', {
          name: '1995년 1월 1일',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: '이전 달' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('Escape로 닫고 날짜 선택 버튼에 포커스를 돌려준다', async () => {
    render(
      <DatePicker
        label="종료일"
        value="2025-12-31"
        min="1995-01-02"
        max="2025-12-31"
        onChange={vi.fn()}
      />,
    );
    const trigger = screen.getByRole('button', { name: /종료일 2025\.12\.31/ });
    await userEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('방향키와 PageDown으로 날짜 포커스를 이동한다', async () => {
    render(
      <DatePicker
        label="시작일"
        value="2020-01-15"
        min="1995-01-02"
        max="2025-12-31"
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: /시작일 2020\.01\.15/ }),
    );
    const selected = screen.getByRole('gridcell', {
      name: '2020년 1월 15일',
    });
    await waitFor(() => expect(document.activeElement).toBe(selected));
    fireEvent.keyDown(selected, { key: 'ArrowRight' });
    const nextDay = screen.getByRole('gridcell', {
      name: '2020년 1월 16일',
    });
    await waitFor(() => expect(document.activeElement).toBe(nextDay));
    fireEvent.keyDown(nextDay, { key: 'PageDown' });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('gridcell', { name: '2020년 2월 16일' }),
      ),
    );
  });

  it('모바일 배경 닫기 버튼으로 달력을 닫는다', async () => {
    render(
      <DatePicker
        label="종료일"
        value=""
        min="1995-01-02"
        max="2025-12-31"
        onChange={vi.fn()}
      />,
    );
    const trigger = screen.getByRole('button', { name: /종료일 선택/ });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('button', { name: '달력 닫기' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

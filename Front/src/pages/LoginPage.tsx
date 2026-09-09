import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import InlineFieldError from '@/components/ui/InlineFieldError';
import AuthCard from '@/features/auth/AuthCard';
import { useAuth } from '@/features/auth/AuthProvider';
import { login } from '@/features/auth/api';

interface LoginValues {
  email: string;
  password: string;
}

type LoginErrors = Partial<Record<keyof LoginValues, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogin(values: LoginValues): LoginErrors {
  const errors: LoginErrors = {};

  if (!values.email) {
    errors.email = '이메일을 입력해 주세요.';
  } else if (!EMAIL_PATTERN.test(values.email)) {
    errors.email = '올바른 이메일 형식으로 입력해 주세요.';
  }

  if (!values.password) {
    errors.password = '비밀번호를 입력해 주세요.';
  }

  return errors;
}

function loginValuesFrom(form: HTMLFormElement): LoginValues {
  const data = new FormData(form);
  return {
    email: String(data.get('email') ?? '').trim(),
    password: String(data.get('password') ?? ''),
  };
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { authenticate } = useAuth();
  const [errors, setErrors] = useState<LoginErrors>({});
  const [formError, setFormError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearError = (field: keyof LoginValues) => {
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(undefined);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = loginValuesFrom(form);
    const nextErrors = validateLogin(values);
    setErrors(nextErrors);
    setFormError(undefined);

    const firstInvalidField = Object.keys(nextErrors)[0];
    if (firstInvalidField) {
      const field = form.elements.namedItem(firstInvalidField);
      if (field instanceof HTMLElement) {
        field.focus();
      }
      return;
    }

    setIsSubmitting(true);
    try {
      authenticate(await login(values));
      void navigate('/diagnosis', { replace: true });
    } catch (error) {
      setFormError(
        error instanceof ApiError
          ? error.message
          : '로그인 중 문제가 발생했습니다. 다시 시도해 주세요.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="로그인"
      description="클라셋에서 투자 학습을 이어가세요."
      footer={
        <>
          아직 계정이 없나요?{' '}
          <Link
            to="/signup"
            className="font-semibold text-primary-hover hover:underline"
          >
            회원가입
          </Link>
        </>
      }
    >
      <form className="space-y-5" noValidate onSubmit={handleSubmit}>
        <Input
          id="login-email"
          name="email"
          type="email"
          label="이메일"
          placeholder="user@example.com"
          autoComplete="email"
          inputMode="email"
          errorMessage={errors.email}
          onChange={() => clearError('email')}
          disabled={isSubmitting}
          required
        />
        <Input
          id="login-password"
          name="password"
          type="password"
          label="비밀번호"
          placeholder="비밀번호를 입력해 주세요"
          autoComplete="current-password"
          errorMessage={errors.password}
          onChange={() => clearError('password')}
          disabled={isSubmitting}
          required
        />
        {formError && (
          <InlineFieldError className="rounded-control bg-error-bg p-3">
            {formError}
          </InlineFieldError>
        )}
        <Button
          type="submit"
          className="w-full"
          size="lg"
          loading={isSubmitting}
          loadingLabel="로그인 중"
        >
          로그인
        </Button>
      </form>
    </AuthCard>
  );
}

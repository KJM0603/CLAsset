import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import InlineFieldError from '@/components/ui/InlineFieldError';
import AuthCard from '@/features/auth/AuthCard';
import { useAuth } from '@/features/auth/AuthProvider';
import { signup } from '@/features/auth/api';
import {
  diagnosisSignupState,
  readDiagnosisSignupIntent,
} from '@/features/diagnosis/signupIntent';

export interface SignupValues {
  email: string;
  nickname: string;
  password: string;
  passwordConfirmation: string;
}

export type SignupErrors = Partial<Record<keyof SignupValues, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSignup(values: SignupValues): SignupErrors {
  const errors: SignupErrors = {};

  if (!values.email) {
    errors.email = '이메일을 입력해 주세요.';
  } else if (!EMAIL_PATTERN.test(values.email)) {
    errors.email = '올바른 이메일 형식으로 입력해 주세요.';
  }

  if (!values.nickname) {
    errors.nickname = '닉네임을 입력해 주세요.';
  } else if (values.nickname.length < 2 || values.nickname.length > 10) {
    errors.nickname = '닉네임은 2자 이상 10자 이하로 입력해 주세요.';
  }

  if (!values.password) {
    errors.password = '비밀번호를 입력해 주세요.';
  } else if (values.password.length < 8) {
    errors.password = '비밀번호는 8자 이상 입력해 주세요.';
  }

  if (!values.passwordConfirmation) {
    errors.passwordConfirmation = '비밀번호를 한 번 더 입력해 주세요.';
  } else if (values.password !== values.passwordConfirmation) {
    errors.passwordConfirmation = '비밀번호가 일치하지 않습니다.';
  }

  return errors;
}

function signupValuesFrom(form: HTMLFormElement): SignupValues {
  const data = new FormData(form);

  return {
    email: String(data.get('email') ?? '').trim(),
    nickname: String(data.get('nickname') ?? '').trim(),
    password: String(data.get('password') ?? ''),
    passwordConfirmation: String(data.get('passwordConfirmation') ?? ''),
  };
}

export default function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { authenticate } = useAuth();
  const [diagnosisIntent] = useState(() =>
    readDiagnosisSignupIntent(location.state),
  );
  const [errors, setErrors] = useState<SignupErrors>({});
  const [formError, setFormError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearError = (field: keyof SignupValues) => {
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(undefined);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = signupValuesFrom(form);
    const nextErrors = validateSignup(values);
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
      const session = await signup({
        email: values.email,
        nickname: values.nickname,
        password: values.password,
      });
      authenticate(session);
      void navigate(diagnosisIntent ? '/auth/continue' : '/home', {
        replace: true,
        state: diagnosisIntent
          ? diagnosisSignupState(diagnosisIntent)
          : undefined,
      });
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === 'AUTH_EMAIL_ALREADY_EXISTS'
      ) {
        setErrors({ email: error.message });
        const emailField = form.elements.namedItem('email');
        if (emailField instanceof HTMLElement) {
          emailField.focus();
        }
      } else {
        setFormError(
          error instanceof ApiError
            ? error.message
            : '회원가입 중 문제가 발생했습니다. 다시 시도해 주세요.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="회원가입"
      description="클라셋에서 나만의 투자 학습을 시작하세요."
      footer={
        <>
          이미 계정이 있나요?{' '}
          <Link
            to="/login"
            className="font-semibold text-primary-hover hover:underline"
          >
            로그인
          </Link>
        </>
      }
    >
      <form className="space-y-5" noValidate onSubmit={handleSubmit}>
        <Input
          id="signup-email"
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
          id="signup-nickname"
          name="nickname"
          label="닉네임"
          placeholder="2~10자로 입력해 주세요"
          autoComplete="nickname"
          minLength={2}
          maxLength={10}
          errorMessage={errors.nickname}
          onChange={() => clearError('nickname')}
          disabled={isSubmitting}
          required
        />
        <Input
          id="signup-password"
          name="password"
          type="password"
          label="비밀번호"
          description="8자 이상 입력해 주세요."
          placeholder="비밀번호를 입력해 주세요"
          autoComplete="new-password"
          minLength={8}
          errorMessage={errors.password}
          onChange={() => clearError('password')}
          disabled={isSubmitting}
          required
        />
        <Input
          id="signup-password-confirmation"
          name="passwordConfirmation"
          type="password"
          label="비밀번호 확인"
          placeholder="비밀번호를 다시 입력해 주세요"
          autoComplete="new-password"
          minLength={8}
          errorMessage={errors.passwordConfirmation}
          onChange={() => clearError('passwordConfirmation')}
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
          loadingLabel="가입 중"
        >
          회원가입
        </Button>
      </form>
    </AuthCard>
  );
}

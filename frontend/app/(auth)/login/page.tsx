'use client';


import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLogin } from '@/lib/hooks/useAuth';
import { loginSchema, LoginFormData } from '@/lib/validations/schemas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Logo } from '@/components/ui/logo';

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  const loginMutation = useLogin();

  const onSubmit = (data: LoginFormData) => {
    loginMutation.mutate({ ...data, credential: data.credential.trim() });
  };

  return (
    <div className="myluna-login min-h-screen flex items-center justify-center bg-background px-5 py-10 relative" suppressHydrationWarning>
      {/* Decorative Background Elements */}
      <div className="hidden" />
      <div className="hidden" />

      <Card className="myluna-login-card w-full max-w-md" suppressHydrationWarning>
        <CardHeader className="space-y-5 pb-7" suppressHydrationWarning>
          <div className="flex justify-start pt-2">
            <Logo size="xl" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Masuk ke MyLuna</h1>
          <CardDescription className="text-left text-base" suppressHydrationWarning>
            Masuk ke akun Anda untuk melanjutkan.
          </CardDescription>
        </CardHeader>
        <CardContent suppressHydrationWarning>
          {loginMutation.isError && (
            <Alert variant="destructive" className="mb-6 bg-destructive/10 border-destructive/20 text-destructive animate-in">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                {loginMutation.error?.response?.data?.message === 'Invalid credentials' 
                  ? 'Email/Username atau Kata Sandi salah' 
                  : (loginMutation.error?.response?.data?.message || 'Gagal masuk ke sistem')}
              </AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" suppressHydrationWarning>
            <div className="space-y-2" suppressHydrationWarning>
              <Label htmlFor="credential">Email / Username</Label>
              <Input
                id="credential"
                type="text"
                autoComplete="username"
                placeholder="Masukkan Email atau Username"
                className="bg-card"
                aria-invalid={!!errors.credential}
                aria-describedby={errors.credential ? 'credential-error' : undefined}
                {...register('credential')}
                disabled={loginMutation.isPending}
              />
              {errors.credential && (
                <p id="credential-error" className="text-xs font-medium text-destructive mt-1">{errors.credential.message}</p>
              )}
            </div>

            <div className="space-y-2" suppressHydrationWarning>
              <Label htmlFor="password">Kata Sandi</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Masukkan Kata Sandi"
                  className="bg-card pr-12"
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  {...register('password')}
                  disabled={loginMutation.isPending}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent text-muted-foreground hover:text-foreground"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                  <span className="sr-only">{showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}</span>
                </Button>
              </div>
              {errors.password && (
                <p id="password-error" className="text-xs font-medium text-destructive mt-1">{errors.password.message}</p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full min-h-11 text-base font-semibold"
              disabled={loginMutation.isPending}
            >
              {loginMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Memproses...
                </>
              ) : (
                'Masuk'
              )}
            </Button>
          </form>

        </CardContent>
      </Card>
    </div>
  );
}

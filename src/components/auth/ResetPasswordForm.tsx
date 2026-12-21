
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useAuth } from '@/contexts/AuthContext';
import { CheckCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

const resetPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

interface ResetPasswordFormProps {
  onBackToSignIn: () => void;
}

export const ResetPasswordForm: React.FC<ResetPasswordFormProps> = ({ onBackToSignIn }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const { resetPassword } = useAuth();

  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      email: '',
    },
  });

  const handleResetPassword = async (values: ResetPasswordValues) => {
    setIsLoading(true);
    setResetSuccess(false);
    try {
      await resetPassword(values.email);
      setResetSuccess(true);
      form.reset();
    } catch {
      // resetPassword already showed what went wrong.
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {resetSuccess ? (
        <Alert variant="success" className="mb-4" role="status">
          <CheckCircle className="h-4 w-4" />
          <AlertDescription>
            If that address has an account, a reset link is on its way. Check your inbox and spam folder.
          </AlertDescription>
        </Alert>
      ) : (
        <p className="mb-6 text-center text-muted-foreground">
          Enter your email address and we'll send you a link to reset your password.
        </p>
      )}
      
      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleResetPassword)} className="space-y-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input type="email" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          
          <Button 
            type="submit" 
            className="w-full" 
            disabled={isLoading}
          >
            {isLoading ? "Sending..." : "Send reset link"}
          </Button>
          
          <Button
            type="button"
            variant="link"
            className="w-full text-sm"
            onClick={onBackToSignIn}
          >
            Back to sign in
          </Button>
        </form>
      </Form>
    </>
  );
};

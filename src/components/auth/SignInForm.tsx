import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useAuth } from '@/contexts/AuthContext';
import { GoogleAuthButton } from './GoogleAuthButton';

const signInSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type SignInValues = z.infer<typeof signInSchema>;

interface SignInFormProps {
  onForgotPassword: () => void;
  /** Where to go after signing in with Google. */
  destination?: string;
}

export const SignInForm: React.FC<SignInFormProps> = ({ onForgotPassword, destination }) => {
  const [isLoading, setIsLoading] = useState(false);
  const { signIn } = useAuth();

  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const handleSignIn = async (values: SignInValues) => {
    setIsLoading(true);
    try {
      await signIn(values.email, values.password);
    } catch {
      // signIn already showed what went wrong.
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <GoogleAuthButton destination={destination} />
      
      <p className="text-center text-sm text-muted-foreground">or with email</p>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleSignIn)} className="space-y-4">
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
          
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <Input type="password" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          
          <div className="flex flex-col gap-2">
            <Button 
              type="submit" 
              className="w-full" 
              disabled={isLoading}
            >
              {isLoading ? "Signing in..." : "Sign in"}
            </Button>
            
            <Button
              type="button"
              variant="link"
              className="text-sm text-primary hover:text-primary/80"
              onClick={onForgotPassword}
            >
              Forgot password?
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
};
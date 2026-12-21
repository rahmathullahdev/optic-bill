"use client";

import { useState, useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

const loginSchema = z.object({
  email: z.string().trim().email({ message: "Please enter a valid email address." }),
  password: z.string().min(1, { message: "Password is required." }),
  rememberMe: z.boolean(),
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const { login, user } = useAuth();
  const router = useRouter();

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      rememberMe: false,
    },
  });

  const rememberMe = useWatch({ control: form.control, name: "rememberMe" });

  const onSubmit = async (values: LoginValues) => {
    setIsLoading(true);
    setError(null);

    try {
      if (values.rememberMe) {
        localStorage.setItem("optics_remembered_email", values.email);
      } else {
        localStorage.removeItem("optics_remembered_email");
      }

      await login(values.email, values.password, values.rememberMe);
      router.push("/");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedEmail = localStorage.getItem("optics_remembered_email");
      if (savedEmail) {
        form.setValue("email", savedEmail);
        form.setValue("rememberMe", true);
      }

      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get("expired") === "true") {
        window.history.replaceState({}, document.title, window.location.pathname);
        const timer = window.setTimeout(() => {
          toast.warning("Your session has expired. Please log in again.", {
            id: "session-expired",
            duration: 4000,
          });
        }, 50);
        return () => window.clearTimeout(timer);
      }
    }
  }, [form]);

  useEffect(() => {
    // Only a session this browser holds: a leftover session cookie alone is cleared by the AuthProvider instead.
    if (user && localStorage.getItem("optics_session")) {
      router.push("/");
    }
  }, [user, router]);

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="login-email">Email Address</Label>
        <InputGroup className="h-10 bg-muted/35 focus-within:bg-background border-border/80 transition-colors">
          <InputGroupAddon>
            <Mail className="h-4 w-4 text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput
            id="login-email"
            type="email"
            placeholder="admin@opticspos.com"
            autoComplete="email"
            aria-invalid={!!form.formState.errors.email}
            {...form.register("email")}
          />
        </InputGroup>
        {form.formState.errors.email && (
          <p className="text-xs text-destructive font-medium">
            {form.formState.errors.email.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="login-password">Password</Label>
        <InputGroup className="h-10 bg-muted/35 focus-within:bg-background border-border/80 transition-colors">
          <InputGroupAddon>
            <Lock className="h-4 w-4 text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput
            id="login-password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password"
            autoComplete="current-password"
            aria-invalid={!!form.formState.errors.password}
            {...form.register("password")}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-sm"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {form.formState.errors.password && (
          <p className="text-xs text-destructive font-medium">
            {form.formState.errors.password.message}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between pt-0.5">
        <div className="flex items-center space-x-2">
          <Checkbox
            id="rememberMe"
            checked={rememberMe}
            onCheckedChange={(checked) => form.setValue("rememberMe", checked === true)}
            className="border-muted-foreground/45 bg-background"
          />
          <Label
            htmlFor="rememberMe"
            className="text-sm font-normal text-muted-foreground cursor-pointer"
          >
            Remember me
          </Label>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p className="text-sm font-medium leading-snug">{error}</p>
        </div>
      )}

      <Button type="submit" className="w-full h-10 font-medium shadow-md shadow-primary/20 gap-2" disabled={isLoading}>
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Signing in...
          </>
        ) : (
          <>
            Sign In
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>
    </form>
  );
}

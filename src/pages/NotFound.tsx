import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    logger.warn('NotFound', 'no page at', location.pathname);
  }, [location.pathname]);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="page-title">This page doesn't exist</h1>
      <p className="text-muted-foreground">The link may be old, or mistyped.</p>
      <Button asChild className="mt-2"><Link to="/">Back to Echo</Link></Button>
    </main>
  );
};

export default NotFound;

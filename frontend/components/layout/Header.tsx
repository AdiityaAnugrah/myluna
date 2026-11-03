'use client';

import { useAuthStore } from '@/lib/stores/auth';
import { useLogout } from '@/lib/hooks/useAuth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { LogOut, User, Menu } from 'lucide-react';
import { GlobalSearch } from '@/components/ui/global-search';
import { useUIStore } from '@/lib/stores/ui';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { formatRoleLabel } from '@/lib/utils/roleLabel';
import { RoleGuide } from '@/components/layout/RoleGuide';

export function Header() {
  const user = useAuthStore((state) => state.user);
  const logoutMutation = useLogout();
  const openMobileNav = useUIStore((state) => state.openMobileNav);

  const initials = user?.fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'U';
  const roleLabel = formatRoleLabel(user?.isTestingMode ? (user.originalRole || 'TESTING') : user?.role);

  return (
    <header className="myluna-header sticky top-0 z-50 flex min-h-16 shrink-0 items-center justify-between gap-3 border-b px-4 md:px-6">
      {/* Mobile Sidebar Trigger */}
      <Button 
        variant="ghost" 
        size="icon" 
        className="h-11 w-11 shrink-0 md:hidden -ml-2"
        onClick={openMobileNav}
      >
        <Menu className="h-6 w-6" />
        <span className="sr-only">Menu</span>
      </Button>

      <div className="myluna-header-title hidden shrink-0 xl:block">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">
          Sistem Manajemen Lunarea
        </h2>
      </div>

      {/* Global Search */}
      <div className="myluna-header-search min-w-0 flex-1 max-w-lg">
        <GlobalSearch />
      </div>

      <div className="flex shrink-0 items-center gap-1">
      <RoleGuide />
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Akun ${user?.fullName || 'Saya'}`} className="myluna-account flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:px-3">
          <div className="text-right hidden sm:block">
            <p className="max-w-44 truncate text-sm font-semibold text-foreground">{user?.fullName}</p>
            <p className="text-xs text-muted-foreground">{roleLabel}</p>
          </div>
          <Avatar className="h-9 w-9 border border-border">
            <AvatarFallback className="bg-accent text-accent-foreground text-xs font-semibold">
              {initials}
            </AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>Akun Saya</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/profile" className="cursor-pointer">
              <User className="mr-2 h-4 w-4" />
              <span>Profil</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => logoutMutation.mutate()}
            className="text-red-600 focus:text-red-600"
          >
            <LogOut className="mr-2 h-4 w-4" />
            <span>Keluar</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      </div>
    </header>
  );
}

"use client";

import Link from "next/link";
import { startTransition } from "react";
import { ChevronsUpDown, LogOut, Settings, UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuGroup,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/lib/auth/actions";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "./nav-items";

interface Props {
  name: string | null;
  email: string;
  image: string | null;
  /** Avatar only, for the phone header. */
  compact?: boolean;
}

export function UserMenuDropdown({ name, email, image, compact = false }: Props) {
  const displayName = name ?? email;

  return (
    <DropdownMenu>
      {/* Named by its text, not aria-label, so the name starts with what's on
          screen (voice control users say what they see). */}
      <DropdownMenuTrigger
        className={cn(
          "flex items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact ? "rounded-full" : "w-full p-1.5 hover:bg-sidebar-accent/60",
        )}
      >
        <Avatar aria-hidden>
          {image && <AvatarImage src={image} alt="" />}
          <AvatarFallback>{displayName.charAt(0).toUpperCase()}</AvatarFallback>
        </Avatar>
        {compact && <span className="sr-only">Account menu</span>}
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {displayName}
                <span className="sr-only">, account menu</span>
              </span>
              <span className="block truncate text-xs text-muted-foreground">{email}</span>
            </span>
            <ChevronsUpDown className="size-4 text-muted-foreground" />
          </>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent
        side={compact ? "bottom" : "top"}
        align={compact ? "end" : "start"}
        className="w-56"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
          {/* On phones, pages that don't fit the tab bar live here. */}
          {compact &&
            NAV_ITEMS.filter((item) => item.tabBar === false).map((item) => (
              <DropdownMenuItem key={item.href} render={<Link href={item.href} />}>
                <item.icon />
                {item.label}
              </DropdownMenuItem>
            ))}
          <DropdownMenuItem render={<Link href="/profile" />}>
            <UserRound />
            About you
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/settings" />}>
            <Settings />
            Settings
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => startTransition(() => signOutAction())}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

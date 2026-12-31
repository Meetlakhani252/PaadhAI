"use client";

import { useEffect, useRef, useState } from "react";
import { useClerk } from "@clerk/nextjs";
import { Camera, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initialsOf, useProfile } from "@/lib/profile";

export function ProfileDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { openUserProfile } = useClerk();
  const { profile, updateProfile } = useProfile();
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(profile.name);
      setAvatar(profile.avatar);
      setNameError(null);
      setAvatarError(null);
    }
  }, [open, profile]);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setAvatarError("Please select a valid image file.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError("Image must be 2 MB or smaller.");
      return;
    }
    setAvatarError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setAvatar(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const save = () => {
    if (!name.trim()) {
      setNameError("Display name cannot be empty.");
      return;
    }
    setNameError(null);
    updateProfile({ name: name.trim(), avatar });
    toast.success("Profile updated");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Your profile</DialogTitle>
          <DialogDescription>
            Shows in the sidebar and on your dashboard.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar className="size-16 rounded-2xl">
              {avatar && <AvatarImage src={avatar} alt="Profile photo" />}
              <AvatarFallback className="rounded-2xl bg-primary font-display text-xl text-primary-foreground">
                {initialsOf(name)}
              </AvatarFallback>
            </Avatar>
            <button
              type="button"
              aria-label="Upload profile photo"
              onClick={() => fileRef.current?.click()}
              className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:text-foreground"
            >
              <Camera className="size-3.5" />
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <div className="space-y-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => fileRef.current?.click()}
            >
              Upload photo
            </Button>
            {avatar && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full text-muted-foreground"
                onClick={() => setAvatar(null)}
              >
                <Trash2 className="size-3.5" />
                Remove
              </Button>
            )}
          </div>
          <FormError id="profile-avatar-error" message={avatarError} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="profile-name">Display name</Label>
          <Input
            id="profile-name"
            placeholder="Your name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "profile-name-error" : undefined}
            className={nameError ? "border-destructive focus-visible:ring-destructive" : undefined}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
            }}
          />
          <FormError id="profile-name-error" message={nameError} />
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button type="button" className="w-full rounded-full" onClick={save}>
            Save profile
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full rounded-full"
            onClick={() => {
              onOpenChange(false);
              openUserProfile();
            }}
          >
            <ShieldCheck className="size-4" />
            Account security & 2FA
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


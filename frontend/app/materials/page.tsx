"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  ExternalLink,
  FileText,
  Filter,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Video,
  Bookmark,
  Share2,
  Copy,
  BookOpen,
  Globe,
  Lock,
} from "lucide-react";
import { toast } from "sonner";

import { StudyLayout } from "@/components/study-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useSubjects } from "@/lib/demo-store";
import { initialsOf, useProfile } from "@/lib/profile";
import {
  DEFAULT_MATERIALS,
  StudyMaterial,
  MaterialType,
  MaterialVisibility,
} from "@/lib/materials-data";
import {
  createMaterial,
  deleteMaterial,
  getMaterials,
  updateMaterialVisibility,
} from "@/app/actions/materials";

const TYPE_CONFIG: Record<
  MaterialType,
  { label: string; icon: typeof Video; color: string; badgeClass: string }
> = {
  video: {
    label: "Video",
    icon: Video,
    color: "text-red-500",
    badgeClass: "bg-red-500/10 text-red-600 border-red-500/20",
  },
  notes: {
    label: "Notes",
    icon: FileText,
    color: "text-blue-500",
    badgeClass: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  },
  cheatsheet: {
    label: "Cheatsheet",
    icon: BookOpen,
    color: "text-amber-500",
    badgeClass: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  },
  link: {
    label: "Interactive Tool",
    icon: ExternalLink,
    color: "text-emerald-500",
    badgeClass: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  },
};

function MaterialsContent() {
  const { subjects } = useSubjects();
  const { profile } = useProfile();
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Form State
  const [formTitle, setFormTitle] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formType, setFormType] = useState<MaterialType>("video");
  const [formSubject, setFormSubject] = useState("");
  const [formTopic, setFormTopic] = useState("");
  const [formAuthor, setFormAuthor] = useState("");
  const [formVisibility, setFormVisibility] = useState<MaterialVisibility>("public");

  // Load materials from database (all public + current user's private)
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const rows = await getMaterials();
        if (!cancelled) {
          setMaterials(rows);
        }
      } catch {
        if (!cancelled) {
          toast.error("Failed to load study materials.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const allMaterials = useMemo(() => {
    return [...materials, ...DEFAULT_MATERIALS];
  }, [materials]);

  // Distinct subjects available across active subjects and materials
  const availableSubjects = useMemo(() => {
    const list = new Set<string>();
    subjects.forEach((s) => list.add(s.name));
    allMaterials.forEach((m) => list.add(m.subjectName));
    return Array.from(list);
  }, [subjects, allMaterials]);

  // Filtered materials
  const filteredMaterials = useMemo(() => {
    return allMaterials.filter((m) => {
      const matchSubject =
        selectedSubject === "all" ||
        m.subjectName.toLowerCase() === selectedSubject.toLowerCase();
      const matchType = selectedType === "all" || m.type === selectedType;
      const matchQuery =
        !searchQuery.trim() ||
        m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.subjectName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (m.topicName && m.topicName.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (m.authorOrChannel &&
          m.authorOrChannel.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (m.postedByName &&
          m.postedByName.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (m.postedByUsername &&
          m.postedByUsername.toLowerCase().includes(searchQuery.toLowerCase()));

      return matchSubject && matchType && matchQuery;
    });
  }, [allMaterials, selectedSubject, selectedType, searchQuery]);

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formUrl.trim() || !formSubject.trim()) {
      toast.error("Please fill in the title, URL, and subject.");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createMaterial({
        title: formTitle.trim(),
        description: formDesc.trim() || "User shared study resource.",
        type: formType,
        url: formUrl.trim(),
        subjectName: formSubject.trim(),
        topicName: formTopic.trim() || undefined,
        authorOrChannel: formAuthor.trim() || undefined,
        visibility: formVisibility,
        authorName: profile.name || undefined,
        authorAvatar: profile.avatar,
      });

      setMaterials((prev) => [created, ...prev]);
      toast.success(
        formVisibility === "public"
          ? "Public study material shared with everyone!"
          : "Private study material saved to your library!"
      );

      // Reset Form
      setFormTitle("");
      setFormDesc("");
      setFormUrl("");
      setFormSubject("");
      setFormTopic("");
      setFormAuthor("");
      setFormVisibility("public");
    } catch {
      toast.error("Please sign in to add study materials.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteMaterial = async (id: string) => {
    try {
      await deleteMaterial(id);
      setMaterials((prev) => prev.filter((m) => m.id !== id));
      toast.success("Resource removed");
    } catch {
      toast.error("Failed to remove resource");
    }
  };

  const handleToggleVisibility = async (item: StudyMaterial) => {
    if (!item.isOwner) return;
    const nextVisibility: MaterialVisibility =
      item.visibility === "private" ? "public" : "private";
    try {
      const updated = await updateMaterialVisibility(item.id, nextVisibility);
      setMaterials((prev) =>
        prev.map((m) => (m.id === item.id ? updated : m))
      );
      toast.success(
        nextVisibility === "public"
          ? "Resource is now Public (visible to everyone)"
          : "Resource is now Private (only visible to you)"
      );
    } catch {
      toast.error("Failed to update visibility");
    }
  };

  const copyUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    toast.success("Resource link copied to clipboard");
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Resources</p>
          <h1 className="mt-1 font-display text-4xl tracking-tight text-foreground">
            Study Materials
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Save your own notes, video lectures, cheat sheets, and links — all in one place.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            titleInputRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
            titleInputRef.current?.focus();
          }}
          className="rounded-full shadow-sm"
        >
          <Plus className="mr-1.5 size-4" />
          Add Material
        </Button>
      </div>

      {/* Filter & Search Bar */}
      <div className="mt-8 space-y-4 rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by topic, keyword, or author..."
              className="rounded-full pl-10 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Filter className="size-3.5" /> Filter by:
            </span>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="h-9 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="all">All Types</option>
              <option value="video">Videos</option>
              <option value="notes">Notes</option>
              <option value="cheatsheet">Cheatsheets</option>
              <option value="link">Interactive Tools</option>
            </select>
          </div>
        </div>

        {/* Subject Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
          <button
            onClick={() => setSelectedSubject("all")}
            className={`rounded-full px-3.5 py-1 text-xs font-medium transition-all ${
              selectedSubject === "all"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            All Subjects ({allMaterials.length})
          </button>
          {availableSubjects.map((sub) => {
            const count = allMaterials.filter(
              (m) => m.subjectName.toLowerCase() === sub.toLowerCase()
            ).length;
            return (
              <button
                key={sub}
                onClick={() => setSelectedSubject(sub)}
                className={`rounded-full px-3.5 py-1 text-xs font-medium transition-all ${
                  selectedSubject === sub
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                {sub} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Materials Grid with Inline Empty Resource Card */}
      {isLoading ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-48 animate-pulse rounded-3xl border border-border bg-card/60"
            />
          ))}
        </div>
      ) : (
        <>
          {filteredMaterials.length === 0 &&
            (searchQuery ||
              selectedSubject !== "all" ||
              selectedType !== "all") && (
              <div className="mt-6 flex items-center justify-between rounded-2xl border border-dashed border-border bg-card/60 px-4 py-3 text-xs text-muted-foreground">
                <span>
                  No saved materials match your current search or filters.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedSubject("all");
                    setSelectedType("all");
                  }}
                  className="font-medium text-primary hover:underline"
                >
                  Clear filters
                </button>
              </div>
            )}

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Empty Card where users enter resources according to their need */}
            <form
              onSubmit={handleAddMaterial}
              className="flex flex-col justify-between rounded-3xl border-2 border-dashed border-border bg-card/60 p-5 shadow-sm transition-colors focus-within:border-primary/60 focus-within:bg-card"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    <Plus className="size-3" />
                    New Resource
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Add to library
                  </span>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="inline-title" className="text-xs">
                    Resource Title
                  </Label>
                  <Input
                    ref={titleInputRef}
                    id="inline-title"
                    placeholder="e.g. Dynamic Programming Playlist"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="h-8 text-xs"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="inline-url" className="text-xs">
                    Resource URL
                  </Label>
                  <Input
                    id="inline-url"
                    type="url"
                    placeholder="https://youtube.com/... or https://drive.google.com/..."
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    className="h-8 text-xs"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="inline-type" className="text-xs">
                      Type
                    </Label>
                    <select
                      id="inline-type"
                      value={formType}
                      onChange={(e) =>
                        setFormType(e.target.value as MaterialType)
                      }
                      className="flex h-8 w-full rounded-md border border-input bg-transparent px-2 py-1 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      <option value="video">Video</option>
                      <option value="notes">Notes</option>
                      <option value="cheatsheet">Cheatsheet</option>
                      <option value="link">Link / Tool</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="inline-subject" className="text-xs">
                      Subject
                    </Label>
                    <Input
                      id="inline-subject"
                      placeholder="e.g. Data Structures"
                      value={formSubject}
                      onChange={(e) => setFormSubject(e.target.value)}
                      className="h-8 text-xs"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="inline-topic" className="text-xs">
                      Topic (Optional)
                    </Label>
                    <Input
                      id="inline-topic"
                      placeholder="e.g. Graphs"
                      value={formTopic}
                      onChange={(e) => setFormTopic(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="inline-author" className="text-xs">
                      Source (Optional)
                    </Label>
                    <Input
                      id="inline-author"
                      placeholder="e.g. MIT OCW"
                      value={formAuthor}
                      onChange={(e) => setFormAuthor(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="inline-desc" className="text-xs">
                    Description (Optional)
                  </Label>
                  <Textarea
                    id="inline-desc"
                    rows={2}
                    placeholder="Why this resource is helpful..."
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    className="min-h-[52px] text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setFormVisibility("public")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all ${
                      formVisibility === "public"
                        ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary"
                        : "border-border bg-background text-muted-foreground hover:bg-secondary/60"
                    }`}
                  >
                    <Globe className="size-3.5 text-emerald-600" />
                    Public
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormVisibility("private")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all ${
                      formVisibility === "private"
                        ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary"
                        : "border-border bg-background text-muted-foreground hover:bg-secondary/60"
                    }`}
                  >
                    <Lock className="size-3.5 text-muted-foreground" />
                    Private
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                size="sm"
                className="mt-4 w-full rounded-full"
              >
                {isSubmitting ? "Saving..." : "Save Resource"}
              </Button>
            </form>

            {filteredMaterials.map((item) => {
            const config = TYPE_CONFIG[item.type];
            const Icon = config.icon;

            return (
              <div
                key={item.id}
                className="group flex flex-col justify-between rounded-3xl border border-border bg-card p-5 shadow-sm transition-all hover:border-primary/40 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${config.badgeClass}`}
                      >
                        <Icon className="size-3" />
                        {config.label}
                      </span>
                      {item.isOwner ? (
                        <button
                          type="button"
                          onClick={() => handleToggleVisibility(item)}
                          title="Click to switch between Public and Private"
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80 ${
                            item.visibility === "private"
                              ? "border-border bg-muted text-muted-foreground"
                              : "border-emerald-500/20 bg-emerald-500/10 text-emerald-600"
                          }`}
                        >
                          {item.visibility === "private" ? (
                            <>
                              <Lock className="size-2.5" />
                              Private
                            </>
                          ) : (
                            <>
                              <Globe className="size-2.5" />
                              Public
                            </>
                          )}
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            item.visibility === "private"
                              ? "border-border bg-muted text-muted-foreground"
                              : "border-emerald-500/20 bg-emerald-500/10 text-emerald-600"
                          }`}
                        >
                          {item.visibility === "private" ? (
                            <>
                              <Lock className="size-2.5" />
                              Private
                            </>
                          ) : (
                            <>
                              <Globe className="size-2.5" />
                              Public
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => copyUrl(item.url)}
                        title="Copy link"
                        className="flex size-7 items-center justify-center rounded-full text-muted-foreground opacity-60 transition-opacity hover:opacity-100 hover:text-foreground"
                      >
                        <Copy className="size-3.5" />
                      </button>
                      {item.isOwner && (
                        <button
                          onClick={() => handleDeleteMaterial(item.id)}
                          title="Delete resource"
                          className="flex size-7 items-center justify-center rounded-full text-muted-foreground opacity-60 transition-opacity hover:text-destructive hover:opacity-100"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <h3 className="mt-3 text-base font-semibold leading-snug tracking-tight text-foreground line-clamp-2">
                    {item.title}
                  </h3>

                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground line-clamp-3">
                    {item.description}
                  </p>
                </div>

                <div className="mt-4 space-y-3">
                  {/* Posted by user (avatar + name + @username) */}
                  <div className="flex items-center gap-2.5">
                    <Avatar className="size-7 border border-border">
                      {item.postedByAvatar ? (
                        <AvatarImage
                          src={item.postedByAvatar}
                          alt={item.postedByName || "Student"}
                        />
                      ) : null}
                      <AvatarFallback className="text-[10px] font-semibold">
                        {initialsOf(item.postedByName || "Student")}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 leading-tight">
                      <p className="truncate text-xs font-medium text-foreground">
                        {item.postedByName || "Student"}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {item.postedByUsername || "@student"}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground">
                  <div className="truncate max-w-[160px]">
                    <span className="font-medium text-foreground">
                      {item.subjectName}
                    </span>
                    {item.topicName && (
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {item.topicName}
                      </span>
                    )}
                  </div>

                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                  >
                    Open
                    <ExternalLink className="size-3" />
                  </a>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </>
      )}
    </div>
  );
}

export default function MaterialsPage() {
  return (
    <StudyLayout>
      <MaterialsContent />
    </StudyLayout>
  );
}


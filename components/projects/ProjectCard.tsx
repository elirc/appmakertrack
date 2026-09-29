"use client";

import Link from "next/link";
import { ProjectWithStats } from "@/types";
import { Card } from "@/components/ui/Card";
import { formatDuration } from "@/lib/utils";

interface ProjectCardProps {
  project: ProjectWithStats;
}

export function ProjectCard({ project }: ProjectCardProps) {
  return (
    <Link href={`/projects/${project.id}`}>
      <Card className="hover:shadow-md transition-shadow cursor-pointer p-6">
        <div className="flex items-center gap-3 mb-3">
          <div
            className="w-4 h-4 rounded-full flex-shrink-0"
            style={{ backgroundColor: project.color || "#3B82F6" }}
          />
          <h3 className="text-lg font-semibold truncate">{project.name}</h3>
        </div>

        {project.description && (
          <p className="text-sm text-gray-600 mb-4 line-clamp-2">
            {project.description}
          </p>
        )}

        <div className="flex items-center justify-between text-sm text-gray-500">
          <span>{project._count?.tickets || 0} tickets</span>
          <span>{formatDuration(project.totalTime || 0)} tracked</span>
        </div>
      </Card>
    </Link>
  );
}

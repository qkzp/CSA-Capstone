import { Avatar, Skeleton } from "@mantine/core";
import { usePhoto } from "../data/usePhoto";
import type { Student } from "../types";

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** Student photo with an initials fallback (no photo uploaded, or offline). */
export function StudentPhoto({ student, size }: { student: Student; size: number }) {
  const { url, failed } = usePhoto(student.photoPath);
  if (student.photoPath && !url && !failed) return <Skeleton height={size} width={size} radius="md" />;
  return (
    <Avatar src={url} alt={url ? `Photo of ${student.name}` : undefined} size={size} radius="md" color="initials" name={student.name}>
      {initials(student.name)}
    </Avatar>
  );
}

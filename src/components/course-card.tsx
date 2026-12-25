import Link from "next/link";
import { type Course } from "@/lib/courses";

export function CourseCard({
  course,
  compact = false,
  showJoinAction = false,
  enrolled = false,
  hrefOverride,
  actionLabel,
}: {
  course: Course;
  compact?: boolean;
  showJoinAction?: boolean;
  userId?: string | null;
  enrolled?: boolean;
  hrefOverride?: string;
  actionLabel?: string;
}) {
  const cardHref = hrefOverride ?? `/courses/${course.slug}`;

  return (
    <article className={`course-card${compact ? " course-card-compact" : ""}`}>
      <Link className="course-art" href={cardHref} aria-label={`View ${course.title}`}>
        {course.thumbnail_url ? (
          <img className="course-art-image" src={course.thumbnail_url} alt={course.title} loading="lazy" />
        ) : (
          <>
            <span className="course-art-orbit" />
            <span className="course-art-arch" />
            <span className="course-art-label">{course.category?.name || course.level || "Guided learning"}</span>
            <span className="course-art-index">{String(course.title.charAt(0)).toUpperCase()}</span>
          </>
        )}
      </Link>
      <div className="course-card-content">
        <div className="course-meta">
          <span>{course.category?.name || course.level || "Guided learning"}</span>
          {course.language ? (
            <>
              <span className="meta-dot" />
              <span>{course.language}</span>
            </>
          ) : null}
        </div>
        <h3><Link href={cardHref}>{course.title}</Link></h3>
        {course.subtitle && <p className="course-subtitle">{course.subtitle}</p>}
        <p>{course.summary || "A structured course designed to help you learn at a steady pace."}</p>
        {showJoinAction ? <div className="course-card-actions">
          {enrolled ? <Link className="button button-primary button-full" href={`/portal?courseId=${course.id}#kithaab`}>Enrolled · Open Kithaab &amp; Class</Link>
            : <Link className="button button-primary button-full" href={`/courses/${course.slug}#enroll-whatsapp`}>Select Ratio &amp; Enroll <span aria-hidden="true">→</span></Link>}
        </div> : <Link className="text-link" href={cardHref}>{actionLabel ?? "View course"} <span aria-hidden="true">→</span></Link>}
      </div>
    </article>
  );
}

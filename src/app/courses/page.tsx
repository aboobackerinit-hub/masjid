import type { Metadata } from "next";
import Link from "next/link";
import { CourseCard } from "@/components/course-card";
import { getCategories, getPublishedCourses } from "@/lib/courses";

export const metadata: Metadata = { title: "Explore courses" };

export default async function CoursesPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  const params = await searchParams;
  const query = params.q?.trim().slice(0, 100) ?? "";
  const category = params.category ?? "";
  const [{ courses, configured }, categories] = await Promise.all([
    getPublishedCourses({ query, category: category || undefined }),
    getCategories(),
  ]);

  return (
    <section className="catalog-page section">
      <div className="shell">
        <div className="page-intro"><span className="eyebrow">Explore the academy</span><h1>Find your next <em>lesson.</em></h1><p>Browse courses created to make meaningful learning clear and approachable.</p></div>
        <form className="catalog-filters" action="/courses">
          <label className="catalog-search"><span aria-hidden="true">⌕</span><input name="q" defaultValue={query} placeholder="Search courses" aria-label="Search courses" /></label>
          <label className="select-wrap"><span className="sr-only">Course category</span><select name="category" defaultValue={category}><option value="">All subjects</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <button className="button button-primary" type="submit">Search <span aria-hidden="true">→</span></button>
        </form>
        <div className="catalog-result-line"><span>{query ? `Results for “${query}”` : "Available courses"}</span><span>{courses.length} {courses.length === 1 ? "course" : "courses"}</span></div>
        {courses.length ? <div className="course-grid">{courses.map((course) => <CourseCard course={course} key={course.id} />)}</div> : (
          <div className="empty-catalog catalog-empty">
            <div className="empty-symbol" aria-hidden="true">✳</div>
            <div><h2>{configured ? "No courses found" : "Course library not connected yet"}</h2><p>{configured ? "Try another search or check back as new classes are added." : "Connect Firebase to publish courses and make them available here."}</p></div>
            {query || category ? <Link className="button button-outline" href="/courses">Clear filters</Link> : null}
          </div>
        )}
      </div>
    </section>
  );
}

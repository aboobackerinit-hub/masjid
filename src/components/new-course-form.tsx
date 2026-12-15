"use client";

import { useActionState } from "react";
import { createCourseAction } from "@/app/portal/teaching/actions";
import type { AuthState } from "@/lib/auth-state";

const initialState: AuthState = {};

export function NewCourseForm({ categories }: { categories: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createCourseAction, initialState);
  return <form action={action} className="course-editor-form">
    <label>Course title<input name="title" required minLength={3} maxLength={120} placeholder="A clear, welcoming title" /></label>
    <label>Short summary<textarea name="summary" rows={2} maxLength={280} placeholder="What will students learn?" /></label>
    <label>Course description<textarea name="description" rows={4} maxLength={8000} placeholder="Introduce the course and its learning goals." /></label>
    <div className="course-form-row"><label>Subject<select name="categoryId"><option value="">Choose a subject</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label><label>Level<select name="level"><option>All levels</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label></div>
    <div className="course-form-row"><label>Price (INR)<input name="priceInr" type="number" min="0" max="1000000" step="0.01" defaultValue="0" required /></label><label>Access duration in days<input name="durationDays" type="number" min="1" max="3650" placeholder="Leave blank for lifetime" /></label></div>
    {state.error && <p className="form-notice form-error" role="alert">{state.error}</p>}
    {state.message && <p className="form-notice form-success" role="status">{state.message}</p>}
    <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Saving draft…" : "Create course draft"}<span aria-hidden="true">→</span></button>
  </form>;
}

begin;

alter table public.rb_posts add column afterthoughts_issue integer;

-- Reservations outlive publication rows, including permanent deletions.
create table public.rb_afterthoughts_issues (
  post_id uuid primary key,
  issue integer not null unique check (issue > 0)
);
alter table public.rb_afterthoughts_issues enable row level security;
revoke all on public.rb_afterthoughts_issues from public, anon, authenticated;

insert into public.rb_afterthoughts_issues values ('4d562e90-3987-4b0d-a54b-ca2e172bf6d2', 1);
insert into public.rb_afterthoughts_issues (post_id, issue)
select id, 1 + row_number() over (order by published_at, id)
from public.rb_posts
where article->>'collection' is null and id <> '4d562e90-3987-4b0d-a54b-ca2e172bf6d2';

update public.rb_posts p set afterthoughts_issue = r.issue
from public.rb_afterthoughts_issues r
where r.post_id = p.id and p.article->>'collection' is null;

create function public.rb_assign_afterthoughts_issue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.article->>'collection' is not null then
    new.afterthoughts_issue := null;
    return new;
  end if;
  -- Serialize the small allocation section; a failed publish rolls it back.
  lock table public.rb_afterthoughts_issues in share row exclusive mode;
  select issue into new.afterthoughts_issue from public.rb_afterthoughts_issues where post_id = new.id;
  if not found then
    insert into public.rb_afterthoughts_issues (post_id, issue)
    select new.id, max(issue) + 1 from public.rb_afterthoughts_issues
    returning issue into new.afterthoughts_issue;
  end if;
  return new;
end $$;
revoke all on function public.rb_assign_afterthoughts_issue() from public, anon, authenticated;
create trigger rb_set_afterthoughts_issue before insert or update of article on public.rb_posts
for each row execute function public.rb_assign_afterthoughts_issue();

commit;

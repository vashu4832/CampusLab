# Identity and academic structure

Migration 202611300002_phase1 adds global accounts, refresh sessions, institution memberships, role permissions, academic units, subject access and audit events. An account can have one active role per institution through its membership. Role transitions and deactivation remove previous subject grants. The database seeds three roles and their permission mappings.

Subjects represent section-specific offerings. Academic units form the hierarchy Department → Program → Year → Semester → Course → Section, with an optional Batch between Section and Subject. Sibling codes are unique within kind and parent. A partial index enforces root code uniqueness. Names and codes can be edited. Parent and kind remain fixed after creation. Composite foreign keys prevent cross-institution parent links and subject grants. Academic and membership changes are audited in the same serializable transaction as the mutation.

Faculty can see their teaching assignments. Students can see their enrollments. Neither read path exposes peer membership records. Institution administrators can configure units and membership access in their own institution. A user with memberships at multiple institutions selects the active institution in the portal.

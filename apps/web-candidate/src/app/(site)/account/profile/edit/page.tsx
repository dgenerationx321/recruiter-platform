'use client';

import { EditMyProfile } from '@recruit/candidates-ui';

export default function EditProfilePage() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <EditMyProfile basePath="/account" />
    </div>
  );
}

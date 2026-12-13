import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ActionForm, TextInput } from '../../../components/common/ActionForm'
import { Resource } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { request } from '../../../services/api'
import type { Named, Session, User } from '../../../services/api'

export function Account({
  session,
  signOut,
}: {
  session: Session
  signOut: () => void
}) {
  const profile = useResource<{
    user: User
    branch: Named | null
    company: Named
  }>('auth/me', session.access_token)
  return (
    <>
      <div className="page-heading">
        <h1>Account</h1>
        <Button variant="outline" size="lg" onClick={signOut}>
          Sign out
        </Button>
      </div>
      <div className="detail-layout">
        <Card className="detail-panel">
          <h2>Profile</h2>
          <Resource {...profile}>
            {profile.data && (
              <dl className="details">
                <div>
                  <dt>Name</dt>
                  <dd>{profile.data.user.name}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{profile.data.user.email}</dd>
                </div>
                <div>
                  <dt>Role</dt>
                  <dd>{profile.data.user.role}</dd>
                </div>
                {profile.data.branch && (
                  <div>
                    <dt>Branch</dt>
                    <dd>{profile.data.branch.name}</dd>
                  </div>
                )}
                <div>
                  <dt>Company</dt>
                  <dd>{profile.data.company.name}</dd>
                </div>
              </dl>
            )}
          </Resource>
        </Card>
        <ActionForm
          title="Change password"
          submitLabel="Change password"
          onSubmit={(form) =>
            request('auth/change-password', session.access_token, {
              method: 'POST',
              body: {
                current_password: form.get('current_password'),
                new_password: form.get('new_password'),
              },
            })
          }
        >
          <TextInput
            name="current_password"
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
          />
          <TextInput
            name="new_password"
            label="New password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
        </ActionForm>
      </div>
    </>
  )
}

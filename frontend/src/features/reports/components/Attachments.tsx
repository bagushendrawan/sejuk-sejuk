import { Card } from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, Notice } from '../../../components/common'
import { ActionForm } from '../../../components/common/ActionForm'
import { RecordList, Resource } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { request } from '../../../services/api'
import type { Attachment, Session } from '../../../services/api'
import { DocumentPreview } from '../../../components/DocumentPreview'

export const receiptTypes = 'image/jpeg,image/png,image/webp,application/pdf'

export function Attachments({
  reportId,
  session,
  editable = false,
}: {
  reportId: string
  session: Session
  editable?: boolean
}) {
  const path = 'report/' + encodeURIComponent(reportId) + '/attachments'
  const files = useResource<{ attachments: Attachment[] }>(
    path,
    session.access_token,
  )
  const rows = files.data?.attachments ?? []
  return (
    <Card className="detail-panel">
      <h2>Attachments</h2>
      <Resource {...files}>
        <RecordList
          rows={rows}
          title="No attachments"
          render={(file) => (
            <li key={file.id}>
              {file.signed_url ? (
                <DocumentPreview url={file.signed_url} name={file.file_name} mimeType={file.mime_type} />
              ) : (
                file.file_name
              )}
              {file.caption && <p>{file.caption}</p>}
              {editable && (
                <Collapsible>
                  <CollapsibleTrigger
                    className="disclosure-trigger"
                    render={<Button variant="ghost" />}
                  >
                    Remove attachment
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ActionForm
                      title={file.file_name}
                      submitLabel="Remove"
                      onSubmit={async () => {
                        await request(
                          path + '/' + encodeURIComponent(file.id),
                          session.access_token,
                          { method: 'DELETE' },
                        )
                        files.reload()
                      }}
                    />
                  </CollapsibleContent>
                </Collapsible>
              )}
            </li>
          )}
        />
        {editable &&
          (rows.length >= 6 ? (
            <Notice>Six attachments have been uploaded.</Notice>
          ) : (
            <ActionForm
              title="Add a photo, video or PDF"
              submitLabel="Upload file"
              onSubmit={async (form) => {
                const file = form.get('file')
                if (!(file instanceof File) || file.size > 20 * 1024 * 1024)
                  throw new Error('Choose a file no larger than 20 MB.')
                await request(path, session.access_token, {
                  method: 'POST',
                  body: form,
                })
                files.reload()
              }}
            >
              <Field
                label="File"
                hint="JPEG, PNG, WebP, MP4 or PDF. Maximum 20 MB per file."
              >
                <Input
                  name="file"
                  type="file"
                  accept={receiptTypes + ',video/mp4'}
                  required
                />
              </Field>
              <Field label="Caption (optional)">
                <Input name="caption" maxLength={500} />
              </Field>
            </ActionForm>
          ))}
      </Resource>
    </Card>
  )
}

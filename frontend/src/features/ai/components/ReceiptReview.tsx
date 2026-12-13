import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useState } from 'react'
import { ErrorText, Field, Notice, message } from '../../../components/common'
import {
  ActionForm,
  TextInput,
  formText,
} from '../../../components/common/ActionForm'
import { label, request } from '../../../services/api'
import { receiptTypes } from '../../reports/components/Attachments'
import { ExtractionDialog } from './ExtractionDialog'
import { DocumentPreview } from '../../../components/DocumentPreview'

type ReceiptFields = {
  payment_method: string | null
  amount: number | null
  currency: string | null
  payment_date: string | null
  transaction_reference: string | null
  customer_name: string | null
  service_type: string | null
  service_details: string | null
}
type Extraction = {
  id: string
  status: 'processing' | 'extracted' | 'confirmed' | 'rejected'
  extracted_data?: { document_type: string; fields: ReceiptFields }
}
const textFields = [
  'currency',
  'payment_date',
  'transaction_reference',
  'customer_name',
  'service_type',
  'service_details',
] as const

export function ReceiptReview({
  token,
  paymentId,
  receiptUrl,
  receiptCaption,
  canUpload,
  canCorrect,
  onCorrected,
}: {
  token: string
  paymentId: string
  receiptUrl: string | null
  receiptCaption?: string | null
  canUpload: boolean
  canCorrect: boolean
  onCorrected: () => Promise<void>
}) {
  const [extraction, setExtraction] = useState<Extraction>()
  const [previewUrl, setPreviewUrl] = useState(receiptUrl)
  const [caption, setCaption] = useState(receiptCaption)
  const [busy, setBusy] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [error, setError] = useState('')
  const document = extraction?.extracted_data
  const fields = document?.fields
  const isReceipt = document?.document_type === 'payment_receipt'

  async function extract() {
    setDialogOpen(true)
    setExtracting(true)
    setBusy(true)
    setError('')
    setExtraction(undefined)
    try {
      setExtraction(
        await request('ai/document/extract', token, {
          method: 'POST',
          body: { payment_id: paymentId },
        }),
      )
    } catch (failure) {
      setError(message(failure))
    } finally {
      setExtracting(false)
      setBusy(false)
    }
  }

  async function upload(form: FormData) {
    const receipt = await request<{ receipt_signed_url: string }>(
      'report/payments/' + encodeURIComponent(paymentId) + '/receipt',
      token,
      { method: 'POST', body: form },
    )
    setPreviewUrl(receipt.receipt_signed_url)
    setCaption(String(form.get('caption') ?? '').trim())
    setExtraction(undefined)
    void extract()
  }

  async function review(form?: FormData) {
    if (!extraction) return
    setBusy(true)
    setError('')
    try {
      const correction = form ? formText(form, 'correction_reason') : ''
      const amount = form ? formText(form, 'amount') : ''
      const result = await request<Pick<Extraction, 'status'>>(
        'ai/document/' + extraction.id + '/review',
        token,
        {
          method: 'POST',
          body: form
            ? {
                status: 'confirmed',
                fields: {
                  ...Object.fromEntries(
                    textFields.map((name) => [
                      name,
                      formText(form, name) || null,
                    ]),
                  ),
                  payment_method: formText(form, 'payment_method') || null,
                  amount: amount ? Number(amount) : null,
                },
                ...(correction ? { correction_reason: correction } : {}),
              }
            : { status: 'rejected' },
        },
      )
      setExtraction({ ...extraction, status: result.status })
      if (correction) await onCorrected()
    } catch (failure) {
      if (form) throw failure
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 grid gap-2">
      {previewUrl && (
        <DocumentPreview url={previewUrl} name="receipt" />
      )}
      {caption && <p>{caption}</p>}
      {previewUrl &&
        (!extraction ||
          ['processing', 'rejected'].includes(extraction.status)) && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void extract()}
          >
            {busy
              ? 'Reading receipt…'
              : extraction?.status === 'processing'
                ? 'Check extraction'
                : 'Extract receipt fields'}
          </Button>
        )}
      <ErrorText error={error} />
      {extraction?.status === 'processing' && (
        <Notice>Extraction is in progress.</Notice>
      )}
      {extraction?.status === 'confirmed' && (
        <Notice>Receipt review confirmed.</Notice>
      )}
      {extraction?.status === 'rejected' && (
        <Notice>Extraction rejected.</Notice>
      )}
      {extraction?.status === 'extracted' && fields && (
        <Button
          type="button"
          variant="outline"
          onClick={() => setDialogOpen(true)}
        >
          Review extracted fields
        </Button>
      )}
      <ExtractionDialog
        open={dialogOpen}
        loading={extracting}
        onClose={() => setDialogOpen(false)}
      >
        <ErrorText error={error} />
        {extraction?.status === 'processing' && (
          <Notice>
            Extraction is still in progress. Close this window and select Check
            extraction to try again.
          </Notice>
        )}
        {extraction?.status === 'confirmed' && (
          <Notice>Receipt review confirmed.</Notice>
        )}
        {extraction?.status === 'rejected' && (
          <Notice>Extraction rejected.</Notice>
        )}
        {extraction?.status === 'extracted' && fields && (
          <>
            <ActionForm
              title="Review extracted fields"
              submitLabel="Confirm fields"
              submitDisabled={busy}
              onSubmit={review}
            >
              <p>
                {label(document.document_type)} · Compare with the original
                receipt before confirming.
              </p>
              {previewUrl && <DocumentPreview url={previewUrl} name="receipt" />}
              {!isReceipt && (
                <Notice>
                  Payment fields are unavailable for this document type.
                </Notice>
              )}
              {isReceipt && (
                <>
                  <Field label="Payment method">
                    <NativeSelect
                      name="payment_method"
                      defaultValue={fields.payment_method ?? ''}
                    >
                      <NativeSelectOption value="">Unknown</NativeSelectOption>
                      <NativeSelectOption value="bank_transfer">
                        Bank transfer
                      </NativeSelectOption>
                      <NativeSelectOption value="ewallet">
                        E-wallet
                      </NativeSelectOption>
                      <NativeSelectOption value="cash">Cash</NativeSelectOption>
                      <NativeSelectOption value="other">
                        Other
                      </NativeSelectOption>
                    </NativeSelect>
                  </Field>
                  <Field label="Paid amount">
                    <Input
                      name="amount"
                      type="number"
                      min="0"
                      step="0.01"
                      defaultValue={fields.amount ?? ''}
                    />
                  </Field>
                </>
              )}
              {textFields
                .filter(
                  (name) =>
                    isReceipt ||
                    !['payment_date', 'transaction_reference'].includes(name),
                )
                .map((name) => (
                  <TextInput
                    key={name}
                    name={name}
                    label={label(name)}
                    value={fields[name]}
                    type={name === 'payment_date' ? 'date' : 'text'}
                  />
                ))}
              {isReceipt && canCorrect && (
                <Field
                  label="Payment correction reason"
                  hint="Leave blank to save the reviewed fields only. A reason applies the reviewed MYR amount and payment method to this payment."
                >
                  <Input name="correction_reason" maxLength={500} />
                </Field>
              )}
            </ActionForm>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void review()}
            >
              Reject extraction
            </Button>
          </>
        )}
      </ExtractionDialog>
      {canUpload && !previewUrl && (
        <Collapsible>
          <CollapsibleTrigger
            className="disclosure-trigger"
            render={<Button variant="ghost" />}
          >
            Upload receipt
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ActionForm
              title="Payment receipt"
              submitLabel="Upload"
              submitDisabled={busy}
              onSubmit={upload}
            >
              <Field label="Receipt photo or PDF">
                <Input type="file" name="file" accept={receiptTypes} required />
              </Field>
              <Field label="Caption (optional)">
                <Input name="caption" maxLength={500} />
              </Field>
            </ActionForm>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  )
}

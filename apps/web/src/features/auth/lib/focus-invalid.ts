/** ย้าย focus ไปช่องแรกที่ผิด (รอให้ React วาด aria-invalid ก่อน) */
export function focusFirstInvalid(form: HTMLFormElement | null) {
    requestAnimationFrame(() => {
        form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    })
}

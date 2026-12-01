'use client'
import { useState, type ComponentProps } from 'react'
import { Icon } from '@/components/ui/Icon'
import { Field } from './Field'

type Props = Omit<ComponentProps<typeof Field>, 'type' | 'trailing'> & {
    showLabel: string
    hideLabel: string
}

export function PasswordField({ showLabel, hideLabel, ...props }: Props) {
    const [shown, setShown] = useState(false)
    return (
        <Field
            {...props}
            type={shown ? 'text' : 'password'}
            trailing={
                <button
                    type="button"
                    onClick={() => setShown((s) => !s)}
                    aria-label={shown ? hideLabel : showLabel}
                    aria-pressed={shown}
                    className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-text/70 hover:text-text"
                >
                    <Icon name={shown ? 'eyeOff' : 'eye'} size={18} />
                </button>
            }
        />
    )
}

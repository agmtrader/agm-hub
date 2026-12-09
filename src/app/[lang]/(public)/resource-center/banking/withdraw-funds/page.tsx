'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'

import { ResourceSnapshot } from '@/components/hub/resource-center/ResourceSnapshot'
import { ResourceSteps } from '@/components/hub/resource-center/ResourceSteps'
import { ResourceGuidePage } from '@/components/hub/resource-center/ResourceGuidePage'
import { Button } from '@/components/ui/button'
import { formatURL } from '@/utils/language/lang'
import { useTranslationProvider } from '@/utils/providers/TranslationProvider'

const guideContent = {
  en: {
    eyebrow: 'Banking',
    title: 'Withdraw Funds',
    description:
      'This guide follows the IBKR Client Portal withdrawal flow for sending funds out of your account using saved or newly entered withdrawal instructions.',
    back: 'Back to Resource Center',
    snapshotTitle: 'Method snapshot',
    speed: {
      label: 'Speed',
      value: 'Depends on destination',
      detail:
        'Withdrawals can be fast for supported electronic destinations, but the final arrival time still depends on the bank, currency, and withdrawal rail.',
    },
    fees: {
      label: 'Fees',
      value: 'Method-specific',
      detail:
        'IBKR charges depend on the withdrawal type. For bank wires, IBKR commonly gives one free withdrawal per calendar month and then applies charges.',
    },
    stepsSummary: {
      label: 'Steps',
      value: 'Bank setup and withdrawal',
      detail:
        'Choose a saved destination or add one first, then submit a separate withdrawal request.',
    },
    instructionsTitle: 'Enter a Withdrawal Request',
    intro: 'Use the Transfer Funds area in Client Portal to submit a withdrawal request.',
    steps: [
      {
        title: 'Sign in to Client Portal',
        body: 'Sign in to your IBKR Client Portal and complete any security check requested.',
      },
      {
        title: 'Open Transfer Funds',
        body: 'Click Transfer & Pay, then Transfer Funds.',
        note: 'Alternative path: click Menu in the top-left corner, then Transfer & Pay, then Transfer Funds.',
      },
      {
        title: 'Select the account',
        body: 'If you manage multiple accounts, choose the account you want to withdraw from and click Continue.',
      },
      {
        title: 'Choose Withdraw Funds',
        body: 'From the Transfer Funds screen, select Withdraw Funds.',
      },
      {
        title: 'Select or add withdrawal instructions',
        body: 'If your bank information is already saved, select it and continue to the withdrawal amount. Otherwise, choose to add new withdrawal instructions and select the available transfer method.',
      },
      {
        title: 'Add and confirm new bank information, if needed',
        body: 'Enter the currency and bank details IBKR requests. Review the information and complete any identity or security confirmation to save it.',
        note: 'Saving bank information does not submit a withdrawal or move money. You still need to create a withdrawal request.',
      },
      {
        title: 'Start the withdrawal',
        body: 'After saving a new destination, use Create Transfer if offered, or return to Transfer & Pay, then Transfer Funds, and choose the withdrawal option. Select your saved bank information.',
      },
      {
        title: 'Enter the withdrawal amount',
        body: 'Enter the amount and complete any other withdrawal details requested. Review the destination, currency, amount and any displayed fees, then continue.',
      },
      {
        title: 'Confirm and submit the withdrawal',
        body: 'Complete any identity or security check IBKR requests for the withdrawal, then submit it.',
      },
      {
        title: 'Check the submission confirmation',
        body: 'Look for confirmation that the withdrawal was submitted and keep the reference number if one is shown. Submission does not mean the funds have arrived at your bank.',
      },
    ],
  },
  es: {
    eyebrow: 'Banca',
    title: 'Retirar Fondos',
    description:
      'Esta guía sigue el flujo de retiros de IBKR Client Portal para enviar fondos fuera de su cuenta usando instrucciones guardadas o nuevas instrucciones de retiro.',
    back: 'Volver al Centro de Recursos',
    snapshotTitle: 'Resumen del método',
    speed: {
      label: 'Velocidad',
      value: 'Depende del destino',
      detail:
        'Los retiros pueden ser rápidos para destinos electrónicos soportados, pero el tiempo final depende del banco, la moneda y la vía de retiro.',
    },
    fees: {
      label: 'Cargos',
      value: 'Dependen del método',
      detail:
        'Los cargos de IBKR dependen del tipo de retiro. Para transferencias bancarias, IBKR normalmente da un retiro gratis por mes calendario y luego cobra.',
    },
    stepsSummary: {
      label: 'Pasos',
      value: 'Configurar el banco y retirar',
      detail:
        'Elija un destino guardado o agregue uno primero; luego envíe una solicitud de retiro por separado.',
    },
    instructionsTitle: 'Ingresar una solicitud de retiro',
    intro: 'Use el área de Transfer Funds en Client Portal para enviar una solicitud de retiro.',
    steps: [
      {
        title: 'Ingrese a Client Portal',
        body: 'Inicie sesión en su IBKR Client Portal y complete cualquier validación de seguridad que se le solicite.',
      },
      {
        title: 'Abra Transfer Funds',
        body: 'Haga clic en Transfer & Pay y luego en Transfer Funds.',
        note: 'Ruta alternativa: haga clic en Menu en la esquina superior izquierda, luego en Transfer & Pay y después en Transfer Funds.',
      },
      {
        title: 'Seleccione la cuenta',
        body: 'Si administra varias cuentas, elija la cuenta desde la cual desea retirar fondos y haga clic en Continue.',
      },
      {
        title: 'Elija Withdraw Funds',
        body: 'Desde la pantalla de Transfer Funds, seleccione Withdraw Funds.',
      },
      {
        title: 'Seleccione o agregue instrucciones de retiro',
        body: 'Si ya tiene información bancaria guardada, selecciónela y continúe al monto del retiro. De lo contrario, elija agregar nuevas instrucciones de retiro y seleccione el método de transferencia disponible.',
      },
      {
        title: 'Agregue y confirme los datos bancarios nuevos, si hace falta',
        body: 'Ingrese la moneda y los datos bancarios que IBKR solicite. Revise la información y complete la confirmación de identidad o seguridad que se le pida para guardarla.',
        note: 'Guardar la información bancaria no envía un retiro ni mueve dinero. Todavía debe crear una solicitud de retiro.',
      },
      {
        title: 'Inicie el retiro',
        body: 'Después de guardar un destino nuevo, use Create Transfer si aparece, o regrese a Transfer & Pay, luego a Transfer Funds y elija la opción de retiro. Seleccione la información bancaria guardada.',
      },
      {
        title: 'Ingrese el monto del retiro',
        body: 'Ingrese el monto y complete los demás datos del retiro que se soliciten. Revise el destino, la moneda, el monto y los cargos que se muestren; luego continúe.',
      },
      {
        title: 'Confirme y envíe el retiro',
        body: 'Complete la validación de identidad o seguridad que IBKR solicite para el retiro y luego envíe la solicitud.',
      },
      {
        title: 'Compruebe la confirmación de envío',
        body: 'Busque la confirmación de que se envió el retiro y guarde el número de referencia si aparece. El envío no significa que los fondos ya hayan llegado a su banco.',
      },
    ],
  },
} as const

const WithdrawFundsPage = () => <ResourceGuidePage sectionAnchor="banking" content={guideContent} />

export default WithdrawFundsPage

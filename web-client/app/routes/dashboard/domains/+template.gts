import DomainManager from './domain-manager.gts';

<template>
  {{! @glint-expect-error - route templates do not have typed @model }}
  <DomainManager @accountId={{@model.accountId}} @isAdmin={{@model.isAdmin}} @billing={{@model.billing}} @domains={{@model.domains}} />
</template>

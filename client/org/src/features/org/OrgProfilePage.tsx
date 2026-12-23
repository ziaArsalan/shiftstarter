import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { applyApiError } from "@shared/lib/formErrors";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Input, Textarea } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { useAuth } from "@shared/features/auth/AuthContext";
import type { Organization, PharmacyLocation } from "@shared/lib/types";
import { ChainPicker } from "../chains/ChainPicker";
import { PROVINCES } from "../registration/constants";

type OrgForm = {
  name: string;
  description: string;
  contactPhone: string;
  website: string;
  chainId: string;
  chainOther: string;
};

const FIELDS: Array<keyof OrgForm> = ["name", "description", "contactPhone", "website", "chainId", "chainOther"];

/** Locations hold the province as typed: "ON" or "Ontario". */
function provinceCode(state: string | undefined): string | null {
  const s = state?.trim().toLowerCase();
  return PROVINCES.find((p) => p.id.toLowerCase() === s || p.label.toLowerCase() === s)?.id ?? null;
}

export function OrgProfilePage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { refreshMe } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["org"],
    queryFn: () => api<{ organization: Organization }>("/orgs/me"),
  });
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OrgForm>();

  const { data: locationData } = useQuery({
    queryKey: ["org-locations"],
    queryFn: () => api<{ locations: PharmacyLocation[] }>("/orgs/me/locations"),
  });

  const selectedChainId = watch("chainId");
  const typedChain = watch("chainOther");
  const province = provinceCode(locationData?.locations[0]?.state);

  useEffect(() => {
    if (data?.organization) {
      const o = data.organization;
      reset({
        name: o.name ?? "",
        description: o.description ?? "",
        contactPhone: o.contactPhone ?? "",
        website: o.website ?? "",
        chainId: o.chainId ?? "",
        chainOther: o.chainOther ?? "",
      });
    }
  }, [data, reset]);

  const mutation = useMutation({
    mutationFn: (v: OrgForm) =>
      api<{ organization: Organization }>("/orgs/me", {
        method: "PUT",
        body: {
          name: v.name.trim() || undefined,
          description: v.description.trim() || undefined,
          contactPhone: v.contactPhone.trim() || undefined,
          website: v.website.trim() || undefined,
          chainId: v.chainId || null,
          chainOther: v.chainOther || null,
        },
      }),
    onSuccess: async (res) => {
      queryClient.setQueryData(["org"], res);
      notify("Organization saved", "success");
      await refreshMe();
    },
  });

  async function onSubmit(values: OrgForm) {
    setFormError(null);
    try {
      await mutation.mutateAsync(values);
    } catch (err) {
      setFormError(applyApiError(err, setError, FIELDS));
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-brand-navy">Organization profile</h1>
      {formError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
        >
          {formError}
        </div>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
        <Card>
          <CardTitle>Details</CardTitle>
          <div className="mt-4 space-y-4">
            <FormField label="Organization name" htmlFor="name" error={errors.name?.message}>
              <Input id="name" {...register("name")} />
            </FormField>
            <FormField label="Pharmacy chain" error={errors.chainId?.message ?? errors.chainOther?.message} hint="The name on your sign.">
              <ChainPicker
                value={{ chainId: selectedChainId || null, chainOther: typedChain || null }}
                province={province}
                onChange={(choice) => {
                  setValue("chainId", choice.chainId ?? "", { shouldDirty: true });
                  setValue("chainOther", choice.chainOther ?? "", { shouldDirty: true });
                }}
              />
            </FormField>
            <FormField label="Description" htmlFor="description" error={errors.description?.message}>
              <Textarea id="description" rows={3} {...register("description")} />
            </FormField>
            <FormField label="Contact phone" htmlFor="contactPhone" error={errors.contactPhone?.message}>
              <Input id="contactPhone" {...register("contactPhone")} />
            </FormField>
            <FormField
              label="Website"
              htmlFor="website"
              error={errors.website?.message}
              hint="Include https://"
            >
              <Input id="website" {...register("website")} />
            </FormField>
          </div>
        </Card>
        <div className="flex justify-end">
          <Button type="submit" loading={isSubmitting || mutation.isPending}>
            Save profile
          </Button>
        </div>
      </form>
    </div>
  );
}

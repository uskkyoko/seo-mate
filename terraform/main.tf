terraform {
  required_version = ">= 1.5.0"
  required_providers {
    null = { source = "hashicorp/null", version = "~> 3.2" }
  }
}

variable "cluster_name" {
  description = "Local kind cluster name."
  type        = string
  default     = "seomate"
}

resource "null_resource" "kind_cluster" {
  triggers = {
    cluster_name = var.cluster_name
    config_hash  = filesha256("${path.module}/../kind.yaml")
  }

  provisioner "local-exec" {
    command = "kind create cluster --name ${var.cluster_name} --config ${path.module}/../kind.yaml"
  }
  provisioner "local-exec" {
    when    = destroy
    command = "kind delete cluster --name ${self.triggers.cluster_name}"
  }
}

output "cluster_name" { value = var.cluster_name }
output "kubectl_context" { value = "kind-${var.cluster_name}" }

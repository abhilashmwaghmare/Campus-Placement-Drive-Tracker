data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_ami" "ubuntu_2404" {
  most_recent = true
  owners      = ["099720109477"] # Canonical official

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# Lightweight public-subnet-only VPC: ZERO NAT Gateways ($0/mo saved ~$33/mo)
# checkov:skip=CKV2_AWS_11:VPC Flow Logs omitted on Free-Tier to avoid CloudWatch Logs ingestion costs
resource "aws_vpc" "main" {
  cidr_block           = "10.42.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = {
    Name = "${var.project_name}-vpc"
  }
}

# Lock down the VPC default security group (zero rules)
resource "aws_default_security_group" "default" {
  vpc_id = aws_vpc.main.id
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "${var.project_name}-igw"
  }
}

# checkov:skip=CKV_AWS_130:Single public subnet with strict Security Group avoids paid ~$33/mo NAT Gateway
resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.42.1.0/24"
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = true

  tags = {
    Name = "${var.project_name}-public-subnet"
  }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = {
    Name = "${var.project_name}-public-rt"
  }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "app_ec2" {
  name        = "${var.project_name}-ec2-sg"
  description = "Strict edge Security Group for Campus Placement EC2 (NGINX HTTP/HTTPS + optional locked SSH)"
  vpc_id      = aws_vpc.main.id

  tags = {
    Name = "${var.project_name}-ec2-sg"
  }
}

# checkov:skip=CKV_AWS_260:Port 80 required for public web/reverse-proxy demo entry point
resource "aws_vpc_security_group_ingress_rule" "http" {
  for_each          = toset(var.app_allowed_cidrs)
  security_group_id = aws_security_group.app_ec2.id
  description       = "Allow HTTP traffic to NGINX reverse proxy"
  cidr_ipv4         = each.value
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "https" {
  for_each          = toset(var.app_allowed_cidrs)
  security_group_id = aws_security_group.app_ec2.id
  description       = "Allow HTTPS traffic to NGINX reverse proxy"
  cidr_ipv4         = each.value
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "ssh" {
  count             = var.ssh_allowed_cidr != "" ? 1 : 0
  security_group_id = aws_security_group.app_ec2.id
  description       = "Restricted operator SSH access (never 0.0.0.0/0)"
  cidr_ipv4         = var.ssh_allowed_cidr
  from_port         = 22
  to_port           = 22
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "https_out" {
  security_group_id = aws_security_group.app_ec2.id
  description       = "Allow outbound HTTPS for apt, GHCR/Docker pulls, SSM, and Grafana Cloud"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "http_out" {
  security_group_id = aws_security_group.app_ec2.id
  description       = "Allow outbound HTTP for OS package mirrors"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "dns_udp_out" {
  security_group_id = aws_security_group.app_ec2.id
  description       = "Allow outbound UDP DNS resolution"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 53
  to_port           = 53
  ip_protocol       = "udp"
}

# Keyless AWS Systems Manager (SSM) Session Manager IAM role (least privilege)
resource "aws_iam_role" "ec2_ssm" {
  name = "${var.project_name}-ec2-ssm-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "ec2.amazonaws.com" }
        Action    = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.ec2_ssm.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "ec2_ssm" {
  name = "${var.project_name}-ec2-profile"
  role = aws_iam_role.ec2_ssm.name
}

# checkov:skip=CKV_AWS_126:Detailed CloudWatch monitoring disabled on Free-Tier (~$2.10/mo saved)
# checkov:skip=CKV_AWS_135:EBS optimization enabled by default on t3.micro
resource "aws_instance" "app" {
  ami                         = data.aws_ami.ubuntu_2404.id
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.app_ec2.id]
  iam_instance_profile        = aws_iam_instance_profile.ec2_ssm.name
  key_name                    = var.ssh_key_name != "" ? var.ssh_key_name : null
  associate_public_ip_address = true
  ebs_optimized               = true
  monitoring                  = false

  # Enforce IMDSv2 to prevent SSRF credential theft
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 20
    encrypted             = true
    delete_on_termination = true
  }

  user_data = templatefile("${path.module}/user_data.sh.tpl", {
    project_name = var.project_name
  })

  tags = {
    Name = "${var.project_name}-free-tier-ec2"
  }
}

"""Render the isolated admin test CloudFormation template deterministically."""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
def ref(x): return {"Ref": x}
def sub(x): return {"Fn::Sub": x}
def att(r, a): return {"Fn::GetAtt": [r, a]}
def param(typ="String", **kwargs): return {"Type": typ, **kwargs}
P = {
    "Vpc": param("AWS::EC2::VPC::Id"),
    "AdminSubnetCidr": param(Default="10.254.60.0/24", AllowedPattern=r"10\.254\.[0-9]{1,3}\.0/24"),
    "AvailabilityZone": param("AWS::EC2::AvailabilityZone::Name"),
    "DatabaseSecurityGroup": param("AWS::EC2::SecurityGroup::Id"),
    "PublicTaskSecurityGroup": param("AWS::EC2::SecurityGroup::Id"),
    "S3PrefixList": param(AllowedPattern=r"pl-[a-f0-9]+"),
    "ImageId": param("AWS::EC2::Image::Id"),
    "SourceBucket": param(AllowedPattern=r"[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]"),
    "ContactKeyArn": param(AllowedPattern=r"arn:aws:kms:us-west-2:[0-9]{12}:key/[a-f0-9-]{36}"),
    "ArtifactKmsKeyArn": param(AllowedPattern=r"arn:aws:kms:us-west-2:[0-9]{12}:key/[a-f0-9-]+"),
    "BundleKey": param(AllowedPattern=r"admin/releases/[a-zA-Z0-9._-]+\.tar\.gz"),
    "MeetingArchiveBucket": param(Default="", AllowedPattern=r"^$|^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$"),
    "StagedBundleKey": param(Default="", AllowedPattern=r"^$|^admin/releases/[a-zA-Z0-9._-]+\.tar\.gz$"),
    "StagedBundleVersion": param(Default="", AllowedPattern=r"^$|^[a-zA-Z0-9._~+/-]+$"),
    "BundleVersion": param(AllowedPattern=r"[a-zA-Z0-9._~+/-]+"),
    "BundleSha256": param(AllowedPattern=r"[a-f0-9]{64}"),
    "CaKey": param(AllowedPattern=r"admin/releases/[a-zA-Z0-9._-]+\.pem"),
    "CaVersion": param(AllowedPattern=r"[a-zA-Z0-9._~+/-]+"),
    "CaSha256": param(AllowedPattern=r"[a-f0-9]{64}"),
    "DatabaseHost": param(AllowedPattern=r"[a-z0-9-]+\.cluster-[a-z0-9-]+\.us-west-2\.rds\.amazonaws\.com"),
    "DatabaseClusterResourceId": param(AllowedPattern=r"cluster-[A-Z0-9]+"),
    "CognitoPool": param(AllowedPattern=r"us-west-2_[a-zA-Z0-9]+"),
    "CognitoClient": param(AllowedPattern=r"[a-zA-Z0-9]+")
}
R = {}
def resource(name, typ, props, why, **kw):
    R[name] = {"Type": typ, "Metadata": {"com.aws.cloudformation.Context": {"why": why}}, "Properties": props, **kw}
def tags(name): return [{"Key":"Name","Value":sub("${AWS::StackName}-"+name)},{"Key":"Project","Value":"CommonWealth Collective"},{"Key":"Environment","Value":"test"}]
def sg_rule(port, **kwargs): return {"IpProtocol":"tcp","FromPort":port,"ToPort":port,**kwargs}
resource("Subnet","AWS::EC2::Subnet",{"VpcId":ref("Vpc"),"CidrBlock":ref("AdminSubnetCidr"),"AvailabilityZone":ref("AvailabilityZone"),"MapPublicIpOnLaunch":False,"Tags":tags("isolated")},"Dedicated subnet does not share public application routes.")
resource("Routes","AWS::EC2::RouteTable",{"VpcId":ref("Vpc"),"Tags":tags("isolated")},"No Internet or NAT default route.")
resource("Association","AWS::EC2::SubnetRouteTableAssociation",{"SubnetId":ref("Subnet"),"RouteTableId":ref("Routes")},"Attach only the isolated subnet.")
resource("AdminSg","AWS::EC2::SecurityGroup",{"VpcId":ref("Vpc"),"GroupDescription":"Private test admin; no ingress","SecurityGroupEgress":[sg_rule(5432,DestinationSecurityGroupId=ref("DatabaseSecurityGroup")),sg_rule(443,DestinationPrefixListId=ref("S3PrefixList"))],"Tags":tags("admin")},"No ingress, only TLS artifact fetch and Aurora.")
for name in ["ServiceSg","CognitoSg"]:
    resource(name,"AWS::EC2::SecurityGroup",{"VpcId":ref("Vpc"),"GroupDescription":name+" private endpoint","SecurityGroupEgress":[sg_rule(443,CidrIp=ref("AdminSubnetCidr"))],"Tags":tags(name)},"Isolate endpoint ingress by caller.")
    resource(name+"Ingress","AWS::EC2::SecurityGroupIngress",{"GroupId":ref(name),**sg_rule(443,SourceSecurityGroupId=ref("AdminSg"))},"Only admin may initiate endpoint requests.")
    resource(name+"Egress","AWS::EC2::SecurityGroupEgress",{"GroupId":ref("AdminSg"),**sg_rule(443,DestinationSecurityGroupId=ref(name))},"Only the selected endpoint security groups.")
resource("PublicCognitoIngress","AWS::EC2::SecurityGroupIngress",{"GroupId":ref("CognitoSg"),**sg_rule(443,SourceSecurityGroupId=ref("PublicTaskSecurityGroup"))},"Preserve public ECS JWKS access when Cognito private DNS is active.")
resource("DatabaseIngress","AWS::EC2::SecurityGroupIngress",{"GroupId":ref("DatabaseSecurityGroup"),**sg_rule(5432,SourceSecurityGroupId=ref("AdminSg"))},"Permit only the private API to reach the existing test writer.")
objects=[sub("arn:${AWS::Partition}:s3:::${SourceBucket}/${"+p+"}") for p in ["BundleKey","CaKey"]]
resource("S3Endpoint","AWS::EC2::VPCEndpoint",{"VpcId":ref("Vpc"),"VpcEndpointType":"Gateway","ServiceName":sub("com.amazonaws.${AWS::Region}.s3"),"RouteTableIds":[ref("Routes")],"PolicyDocument":{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":"*","Action":"s3:GetObject","Resource":sub("arn:${AWS::Partition}:s3:::al2023-repos-${AWS::Region}-de612dc2/*")},{"Effect":"Allow","Principal":"*","Action":"s3:GetObjectVersion","Resource":objects,"Condition":{"ArnEquals":{"aws:PrincipalArn":att("AdminRole","Arn")}}}]}},"Restrict isolated S3 routes to Amazon Linux packages, pinned release artifacts, and optional admin-only test recording verification.")
for name, svc in [("Ssm","ssm"),("SsmMessages","ssmmessages"),("Logs","logs"),("Cognito","cognito-idp")]:
    resource(name+"Endpoint","AWS::EC2::VPCEndpoint",{"VpcId":ref("Vpc"),"VpcEndpointType":"Interface","ServiceName":sub("com.amazonaws.${AWS::Region}."+svc),"PrivateDnsEnabled":True,"SubnetIds":[ref("Subnet")],"SecurityGroupIds":[ref("CognitoSg" if name=="Cognito" else "ServiceSg")]},"Private AWS service connection; no Internet route.")
# Private DNS also redirects ECS log delivery. Keep SSM private to the admin host.
resource("TaskLogsSg", "AWS::EC2::SecurityGroup", {
    "VpcId": ref("Vpc"), "GroupDescription": "TaskLogsSg private endpoint",
    "SecurityGroupEgress": [sg_rule(443, CidrIp=ref("AdminSubnetCidr"))],
    "SecurityGroupIngress": [sg_rule(443, SourceSecurityGroupId=ref("PublicTaskSecurityGroup"),
                                     Description="Fargate HTTPS to CloudWatch Logs only")],
    "Tags": tags("TaskLogsSg")
}, "Isolate endpoint ingress by caller.")
R["LogsEndpoint"]["Properties"]["SecurityGroupIds"].append(ref("TaskLogsSg"))
lognames={"Access":"nginx-access","Error":"nginx-error","Api":"api","Bootstrap":"bootstrap"}
for k,v in lognames.items():
    resource(k+"Log","AWS::Logs::LogGroup",{"LogGroupName":sub("/commonwealth/${AWS::StackName}/"+v),"RetentionInDays":1827},"Five-year retention, encrypted at rest by CloudWatch Logs.",DeletionPolicy="Retain",UpdateReplacePolicy="Retain")
logarns=[sub("arn:${AWS::Partition}:logs:${AWS::Region}:${AWS::AccountId}:log-group:/commonwealth/${AWS::StackName}/"+v+":*") for v in lognames.values()]
resource("AdminRole","AWS::IAM::Role",{"AssumeRolePolicyDocument":{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]},"ManagedPolicyArns":[sub("arn:${AWS::Partition}:iam::aws:policy/AmazonSSMManagedInstanceCore")],"Policies":[{"PolicyName":"PinnedArtifactsAndTestDatabase","PolicyDocument":{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"s3:GetObjectVersion","Resource":objects},{"Effect":"Allow","Action":"kms:Decrypt","Resource":ref("ArtifactKmsKeyArn"),"Condition":{"StringEquals":{"kms:ViaService":sub("s3.${AWS::Region}.amazonaws.com"),"kms:EncryptionContext:aws:s3:arn":objects}}},{"Effect":"Allow","Action":"rds-db:connect","Resource":sub("arn:${AWS::Partition}:rds-db:${AWS::Region}:${AWS::AccountId}:dbuser:${DatabaseClusterResourceId}/cw_api")},{"Effect":"Allow","Action":["logs:CreateLogStream","logs:PutLogEvents","logs:DescribeLogStreams"],"Resource":logarns},{"Effect":"Allow","Action":"logs:DescribeLogGroups","Resource":"*"}]}}]},"No database passwords; short-lived instance-role credentials and scoped access.")
# Conditional, exact release access without changing the bootstrap artifact or host.
def nonempty(p): return {"Fn::Not":[{"Fn::Equals":[ref(p),""]}]}
def optional(condition, value): return {"Fn::If":[condition,value,ref("AWS::NoValue")]}
staged = sub("arn:${AWS::Partition}:s3:::${SourceBucket}/${StagedBundleKey}")
staged_read = {"Effect":"Allow","Action":"s3:GetObjectVersion","Resource":staged,
               "Condition":{"StringEquals":{"s3:VersionId":ref("StagedBundleVersion")}}}
staged_decrypt = {"Effect":"Allow","Action":"kms:Decrypt","Resource":ref("ArtifactKmsKeyArn"),
                  "Condition":{"StringEquals":{"kms:ViaService":sub("s3.${AWS::Region}.amazonaws.com"),
                                               "kms:EncryptionContext:aws:s3:arn":staged}}}
archive_endpoint = {"Effect":"Allow","Principal":"*","Action":["s3:GetObject","s3:GetObjectVersion"],
                    "Resource":sub("arn:${AWS::Partition}:s3:::${MeetingArchiveBucket}/meeting-archive/test/*"),
                    "Condition":{"ArnEquals":{"aws:PrincipalArn":att("AdminRole","Arn")}}}
staged_endpoint = {**staged_read,"Principal":"*","Condition":{
    **staged_read["Condition"],"ArnEquals":{"aws:PrincipalArn":att("AdminRole","Arn")}}}
R["S3Endpoint"]["Properties"]["PolicyDocument"]["Statement"] += [
    optional("HasMeetingArchive",archive_endpoint),optional("HasStagedBundle",staged_endpoint)]
R["AdminRole"]["Properties"]["Policies"][0]["PolicyDocument"]["Statement"] += [
    optional("HasStagedBundle",staged_read),optional("HasStagedBundle",staged_decrypt)]
# Do not redirect public tasks through the isolated endpoint.
contact = {"Effect":"Allow", "Action":"kms:Decrypt", "Resource":ref("ContactKeyArn"),
           "Condition":{"StringEquals":{"kms:EncryptionContext:purpose":"volunteer-contact-v1"}}}
R["AdminRole"]["Properties"]["Policies"][0]["PolicyDocument"]["Statement"].append(contact)
resource("PrivateKmsEndpoint", "AWS::EC2::VPCEndpoint", {
    "VpcId":ref("Vpc"), "VpcEndpointType":"Interface", "PrivateDnsEnabled":False,
    "ServiceName":sub("com.amazonaws.${AWS::Region}.kms"),
    "SubnetIds":[ref("Subnet")], "SecurityGroupIds":[ref("ServiceSg")],
    "PolicyDocument":{"Version":"2012-10-17","Statement":[
        {**contact,"Principal":{"AWS":att("AdminRole","Arn")}}]}
}, "Only the isolated reader can decrypt volunteer contacts.")
dns = {"Fn::Select":[1,{"Fn::Split":[":",{"Fn::Select":[0,att("PrivateKmsEndpoint","DnsEntries")]}]}]}
resource("Profile","AWS::IAM::InstanceProfile",{"Roles":[ref("AdminRole")]},"Instance role only.")
boot=(ROOT/"bootstrap.sh").read_text()
for marker, filename in [("__MAIN_CONFIG__","nginx.conf"),("__ADMIN_CONFIG__","nginx-admin.conf")]:
    boot=boot.replace(marker,base64.b64encode((ROOT/filename).read_bytes()).decode())
assert len(boot.encode())<15000, len(boot.encode())
resource("LaunchTemplate","AWS::EC2::LaunchTemplate",{"LaunchTemplateData":{"ImageId":ref("ImageId"),"InstanceType":"t3.small","CreditSpecification":{"CpuCredits":"standard"},"MetadataOptions":{"HttpTokens":"required","HttpEndpoint":"enabled","HttpPutResponseHopLimit":1,"InstanceMetadataTags":"disabled"},"IamInstanceProfile":{"Arn":att("Profile","Arn")},"NetworkInterfaces":[{"DeviceIndex":0,"AssociatePublicIpAddress":False,"DeleteOnTermination":True,"Groups":[ref("AdminSg")],"SubnetId":ref("Subnet")}],"BlockDeviceMappings":[{"DeviceName":"/dev/xvda","Ebs":{"Encrypted":True,"VolumeType":"gp3","VolumeSize":16,"DeleteOnTermination":True}}],"TagSpecifications":[{"ResourceType":"instance","Tags":tags("host")},{"ResourceType":"volume","Tags":tags("root")}],"UserData":{"Fn::Base64":{"Fn::Sub":[boot,{"KmsDns":dns}]}}}},"Encrypted disposable root, IMDSv2, no SSH key, no public IP.")
resource("Host","AWS::EC2::Instance",{"LaunchTemplate":{"LaunchTemplateId":ref("LaunchTemplate"),"Version":att("LaunchTemplate","LatestVersionNumber")}},"Single test instance, not the production HA tier.",DependsOn=["Association","S3Endpoint","SsmEndpoint","SsmMessagesEndpoint","LogsEndpoint","CognitoEndpoint","ServiceSgIngress","CognitoSgIngress","ServiceSgEgress","CognitoSgEgress","PublicCognitoIngress","DatabaseIngress",*[k+"Log" for k in lognames]])
resource("AdminTunnel","AWS::SSM::Document",{"DocumentType":"Session","DocumentFormat":"JSON","Content":{"schemaVersion":"1.0","description":"Fixed local admin HTTPS port forward","sessionType":"Port","properties":{"portNumber":"443","localPortNumber":"8443","type":"LocalPortForwarding"}}},"Fixed port tunnel, no remote host or shell access in this document.")
T={"AWSTemplateFormatVersion":"2010-09-09","Description":"CommonWealth Collective isolated regional test admin host","Metadata":{"AWSToolsMetrics":{"AWSAgentToolkit":"aws-cloudformation@3"}},"Parameters":P,"Conditions":{"HasMeetingArchive":nonempty("MeetingArchiveBucket"),"HasStagedBundle":nonempty("StagedBundleKey")},"Rules":{"StagedBundlePair":{"Assertions":[{"Assert":{"Fn::Or":[{"Fn::And":[{"Fn::Equals":[ref("StagedBundleKey"),""]},{"Fn::Equals":[ref("StagedBundleVersion"),""]}]},{"Fn::And":[nonempty("StagedBundleKey"),nonempty("StagedBundleVersion")]}]},"AssertDescription":"Provide staged artifact key and exact version together."}]}},"Resources":R,"Outputs":{"InstanceId":{"Value":ref("Host")},"SessionDocument":{"Value":ref("AdminTunnel")},"AdminSubnet":{"Value":ref("Subnet")},"AdminSecurityGroup":{"Value":ref("AdminSg")}}}
if __name__=="__main__": (ROOT/"host.json").write_text(json.dumps(T,indent=2)+"\n")
